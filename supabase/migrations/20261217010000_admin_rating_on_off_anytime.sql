-- Allow Admin to turn trainer rating ON and OFF anytime (including after class completion)
-- while still automatically enabling rating once when a class transitions to completed.

begin;

-- 1. Triggers auto-enable rating ONLY when completion transitions from false -> true
create or replace function public.auto_enable_review_on_enrollment_complete()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if coalesce(new.is_completed, false) = true then
    if new.completed_at is null then
      new.completed_at := now();
    end if;
    if tg_op = 'INSERT' or coalesce(old.is_completed, false) = false then
      new.review_allowed := true;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_auto_enable_review_on_enrollment_complete on public.course_enrollments;
create trigger trg_auto_enable_review_on_enrollment_complete
  before insert or update of is_completed on public.course_enrollments
  for each row
  execute function public.auto_enable_review_on_enrollment_complete();

create or replace function public.auto_enable_review_on_profile_complete()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if coalesce(new.classes_completed, false) = true then
    if new.classes_completed_at is null then
      new.classes_completed_at := now();
    end if;
    if tg_op = 'INSERT' or coalesce(old.classes_completed, false) = false then
      new.can_review_trainer := true;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_auto_enable_review_on_profile_complete on public.profiles;
create trigger trg_auto_enable_review_on_profile_complete
  before insert or update of classes_completed on public.profiles
  for each row
  execute function public.auto_enable_review_on_profile_complete();

-- 2. RLS helper checks strictly the toggleable permission columns (can_review_trainer / review_allowed)
--    so when Admin turns rating OFF, it locks rating even if classes_completed is already true.
create or replace function public.can_current_student_review_trainer()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and coalesce(p.can_review_trainer, false) = true
  )
  or exists (
    select 1 from public.course_enrollments ce
    where ce.student_id = (select auth.uid())
      and coalesce(ce.review_allowed, false) = true
  );
$$;

revoke all on function public.can_current_student_review_trainer() from public;
grant execute on function public.can_current_student_review_trainer() to authenticated;

-- 3. Update set_student_review_permission so toggling Rating ON/OFF never alters is_completed
create or replace function public.set_student_review_permission(
  p_student_id uuid,
  p_allowed boolean,
  p_course_id uuid default null
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_allow boolean := coalesce(p_allowed, false);
begin
  if not (select public.is_superuser()) and not (select public.is_trainer()) then
    raise exception 'Only administrators or trainers can update trainer rating permission.';
  end if;

  if p_course_id is not null then
    update public.course_enrollments
       set review_allowed = v_allow
     where student_id = p_student_id
       and course_id = p_course_id;

    update public.profiles
       set can_review_trainer = exists (
         select 1 from public.course_enrollments ce
         where ce.student_id = p_student_id
           and coalesce(ce.review_allowed, false) = true
       )
     where id = p_student_id;
  else
    update public.profiles
       set can_review_trainer = v_allow
     where id = p_student_id;

    update public.course_enrollments
       set review_allowed = v_allow
     where student_id = p_student_id;
  end if;

  return v_allow;
end;
$$;

revoke all on function public.set_student_review_permission(uuid, boolean, uuid) from public;
grant execute on function public.set_student_review_permission(uuid, boolean, uuid) to authenticated;

-- 4. Bulk RPC so Admin can turn rating ON or OFF for all students or a targeted list anytime
create or replace function public.set_all_students_review_permission(
  p_allowed boolean,
  p_student_ids uuid[] default null
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_allow boolean := coalesce(p_allowed, false);
  v_count integer := 0;
begin
  if not (select public.is_superuser()) then
    raise exception 'Only administrators can update bulk trainer rating permissions.';
  end if;

  if p_student_ids is not null and array_length(p_student_ids, 1) > 0 then
    update public.profiles
       set can_review_trainer = v_allow
     where role = 'student'
       and id = any(p_student_ids);
    get diagnostics v_count = row_count;

    update public.course_enrollments
       set review_allowed = v_allow
     where student_id = any(p_student_ids);
  else
    update public.profiles
       set can_review_trainer = v_allow
     where role = 'student';
    get diagnostics v_count = row_count;

    update public.course_enrollments ce
       set review_allowed = v_allow
      from public.profiles p
     where ce.student_id = p.id
       and p.role = 'student';
  end if;

  return v_count;
end;
$$;

revoke all on function public.set_all_students_review_permission(boolean, uuid[]) from public;
grant execute on function public.set_all_students_review_permission(boolean, uuid[]) to authenticated;

notify pgrst, 'reload schema';

commit;
