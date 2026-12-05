-- Migration: Admin-controlled course completion & trainer review permission for students + recursion-safe trainer visibility

begin;

-- 1. Track course completion & trainer review unlock per enrollment and per student profile
alter table public.course_enrollments
  add column if not exists is_completed boolean not null default false,
  add column if not exists completed_at timestamptz,
  add column if not exists review_allowed boolean not null default false;

alter table public.profiles
  add column if not exists can_review_trainer boolean not null default false;

create index if not exists course_enrollments_student_review_idx
  on public.course_enrollments (student_id, review_allowed, is_completed);

-- 2. SECURITY DEFINER helpers so profiles & trainer_reviews policies NEVER trigger RLS recursion
create or replace function public.is_faculty_profile(p_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.courses c where c.trainer_id = p_profile_id
  )
  or exists (
    select 1 from public.trainer_students ts where ts.trainer_id = p_profile_id
  );
$$;

revoke all on function public.is_faculty_profile(uuid) from public;
grant execute on function public.is_faculty_profile(uuid) to authenticated;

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
      and (coalesce(ce.review_allowed, false) = true or coalesce(ce.is_completed, false) = true)
  );
$$;

revoke all on function public.can_current_student_review_trainer() from public;
grant execute on function public.can_current_student_review_trainer() to authenticated;

-- 3. Recursion-free SELECT policy on public.profiles
drop policy if exists "Profiles are visible to their owner, trainers and superusers" on public.profiles;
create policy "Profiles are visible to their owner, trainers and superusers"
  on public.profiles
  for select
  to authenticated
  using (
    id = (select auth.uid())
    or (select public.is_superuser())
    or (select public.is_trainer())
    or (
      (select public.is_student_approved())
      and (
        role = 'trainer'
        or lower(coalesce(full_name, '')) like '%aaron%'
        or (select public.is_faculty_profile(id))
      )
    )
  );

-- 4. Allow students to submit trainer reviews when permitted by Admin upon course completion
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

-- 5. RPC for admins/trainers to grant or revoke trainer review permission after course completion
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
begin
  if not (select public.is_superuser()) and not (select public.is_trainer()) then
    raise exception 'Only administrators or trainers can update course completion review permission.';
  end if;

  if p_course_id is not null then
    update public.course_enrollments
       set is_completed = coalesce(p_allowed, false),
           review_allowed = coalesce(p_allowed, false),
           completed_at = case when coalesce(p_allowed, false) then coalesce(completed_at, v_now) else null end
     where student_id = p_student_id
       and course_id = p_course_id;
  else
    update public.profiles
       set can_review_trainer = coalesce(p_allowed, false)
     where id = p_student_id;

    update public.course_enrollments
       set is_completed = case when coalesce(p_allowed, false) then true else is_completed end,
           review_allowed = coalesce(p_allowed, false),
           completed_at = case when coalesce(p_allowed, false) then coalesce(completed_at, v_now) else completed_at end
     where student_id = p_student_id;
  end if;

  if p_course_id is not null then
    update public.profiles
       set can_review_trainer = exists (
         select 1 from public.course_enrollments ce
         where ce.student_id = p_student_id
           and (coalesce(ce.review_allowed, false) = true or coalesce(ce.is_completed, false) = true)
       )
     where id = p_student_id;
  end if;

  return coalesce(p_allowed, false);
end;
$$;

revoke all on function public.set_student_review_permission(uuid, boolean, uuid) from public;
grant execute on function public.set_student_review_permission(uuid, boolean, uuid) to authenticated;

-- 6. Include faculty trainers, review flags, and enrollment counts in get_trainer_student_assignments()
create or replace function public.get_trainer_student_assignments()
returns json
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  result json;
begin
  select json_build_object(
    'trainers', (
      select json_agg(p)
      from (
        select id, email, full_name, role, timing
        from public.profiles
        where role = 'trainer'
           or lower(coalesce(full_name, '')) like '%aaron%'
           or id in (select trainer_id from public.courses where trainer_id is not null)
      ) p
    ),
    'students', (
      select json_agg(s)
      from (
        select id, email, full_name, role, timing, trainer_id, coalesce(can_review_trainer, false) as can_review_trainer
        from public.profiles
        where role = 'student'
      ) s
    ),
    'assignments', (select json_agg(ts) from public.trainer_students ts),
    'enrollments', (
      select json_agg(ce)
      from (
        select course_id, student_id
        from public.course_enrollments
      ) ce
    )
  ) into result;
  return result;
end;
$$;

grant execute on function public.get_trainer_student_assignments() to anon, authenticated;

-- Ensure realtime on profiles & course_enrollments
alter table public.course_enrollments replica identity full;
alter table public.profiles replica identity full;

commit;
