-- Automatically enable one-time trainer rating when a student's class is marked completed
begin;

alter table public.profiles
  add column if not exists classes_completed boolean not null default false,
  add column if not exists classes_completed_at timestamptz;

alter table public.course_enrollments
  add column if not exists is_completed boolean not null default false,
  add column if not exists completed_at timestamptz,
  add column if not exists review_allowed boolean not null default false;

-- Backfill existing completed enrollments & profiles so rating is automatically enabled
update public.course_enrollments
set
  review_allowed = true,
  completed_at = coalesce(completed_at, now())
where is_completed = true
  and coalesce(review_allowed, false) = false;

update public.profiles p
set
  classes_completed = true,
  classes_completed_at = coalesce(p.classes_completed_at, now()),
  can_review_trainer = true
where p.role = 'student'
  and exists (
    select 1 from public.course_enrollments ce
    where ce.student_id = p.id
      and ce.is_completed = true
  )
  and not exists (
    select 1 from public.course_enrollments ce
    where ce.student_id = p.id
      and coalesce(ce.is_completed, false) = false
  );

-- Keep review_allowed / can_review_trainer in sync automatically whenever classes are marked completed
create or replace function public.auto_enable_review_on_enrollment_complete()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if coalesce(new.is_completed, false) = true then
    new.review_allowed := true;
    if new.completed_at is null then
      new.completed_at := now();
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
    new.can_review_trainer := true;
    if new.classes_completed_at is null then
      new.classes_completed_at := now();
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

-- Update RLS helper so completed classes automatically allow submitting one-time trainer review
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
      and (
        coalesce(p.can_review_trainer, false) = true
        or coalesce(p.classes_completed, false) = true
      )
  )
  or exists (
    select 1 from public.course_enrollments ce
    where ce.student_id = (select auth.uid())
      and (
        coalesce(ce.review_allowed, false) = true
        or coalesce(ce.is_completed, false) = true
      )
  );
$$;

-- RPC to mark student classes completed cleanly from Admin or Trainer Portal
create or replace function public.set_student_classes_completed(
  p_student_id uuid,
  p_completed boolean default true,
  p_course_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_completed boolean := coalesce(p_completed, true);
  v_now timestamptz := case when v_completed then now() else null end;
  v_all_completed boolean := false;
begin
  if not (public.is_superuser() or public.is_trainer()) then
    raise exception 'Only administrators and trainers can update class completion.';
  end if;

  if p_course_id is not null then
    update public.course_enrollments
    set
      is_completed = v_completed,
      completed_at = case when v_completed then coalesce(completed_at, now()) else null end,
      review_allowed = case when v_completed then true else review_allowed end
    where student_id = p_student_id
      and course_id = p_course_id;
  else
    update public.course_enrollments
    set
      is_completed = v_completed,
      completed_at = case when v_completed then coalesce(completed_at, now()) else null end,
      review_allowed = case when v_completed then true else review_allowed end
    where student_id = p_student_id;

    update public.profiles
    set
      classes_completed = v_completed,
      classes_completed_at = v_now,
      can_review_trainer = case when v_completed then true else can_review_trainer end
    where id = p_student_id
      and role = 'student';
  end if;

  if p_course_id is not null then
    select
      coalesce(bool_and(coalesce(is_completed, false)), false)
    into v_all_completed
    from public.course_enrollments
    where student_id = p_student_id;

    update public.profiles
    set
      classes_completed = v_all_completed,
      classes_completed_at = case when v_all_completed then coalesce(classes_completed_at, now()) else null end,
      can_review_trainer = case when v_completed then true else can_review_trainer end
    where id = p_student_id
      and role = 'student';
  end if;
end;
$$;

grant execute on function public.set_student_classes_completed(uuid, boolean, uuid) to authenticated;

notify pgrst, 'reload schema';

commit;
