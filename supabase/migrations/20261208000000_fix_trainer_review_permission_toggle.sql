-- Migration: Fix admin-controlled trainer rating & feedback permissions so Admin can both allow and revoke/lock access cleanly

begin;

-- 1. Check strictly profiles.can_review_trainer or course_enrollments.review_allowed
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

-- 2. Allow Admin / Trainer to cleanly grant or lock student trainer-rating permission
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
  v_now timestamptz := now();
  v_allow boolean := coalesce(p_allowed, false);
begin
  if not (select public.is_superuser()) and not (select public.is_trainer()) then
    raise exception 'Only administrators or trainers can update trainer rating permission.';
  end if;

  if p_course_id is not null then
    update public.course_enrollments
       set review_allowed = v_allow,
           is_completed = case when v_allow then true else is_completed end,
           completed_at = case when v_allow then coalesce(completed_at, v_now) else completed_at end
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
       set review_allowed = v_allow,
           is_completed = case when v_allow then true else is_completed end,
           completed_at = case when v_allow then coalesce(completed_at, v_now) else completed_at end
     where student_id = p_student_id;
  end if;

  return v_allow;
end;
$$;

revoke all on function public.set_student_review_permission(uuid, boolean, uuid) from public;
grant execute on function public.set_student_review_permission(uuid, boolean, uuid) to authenticated;

-- 3. Enforce permission check on both INSERT and UPDATE of student trainer_reviews
drop policy if exists "Approved students can create trainer reviews" on public.trainer_reviews;
create policy "Approved students can create trainer reviews"
  on public.trainer_reviews
  for insert
  to authenticated
  with check (
    (select public.is_superuser())
    or (
      student_id = (select auth.uid())
      and (select public.is_student_approved())
      and (select public.can_current_student_review_trainer())
    )
  );

drop policy if exists "Students can update their own trainer reviews" on public.trainer_reviews;
create policy "Students can update their own trainer reviews"
  on public.trainer_reviews
  for update
  to authenticated
  using (
    (select public.is_superuser())
    or (
      student_id = (select auth.uid())
      and (select public.can_current_student_review_trainer())
    )
  )
  with check (
    (select public.is_superuser())
    or (
      student_id = (select auth.uid())
      and (select public.can_current_student_review_trainer())
    )
  );

commit;
