-- Gate Student ATS Resume Builder behind explicit Administrator permission (OFF by default)

begin;

-- 1. Add per-student boolean flag (default false so Resume Builder stays hidden unless Admin permits)
alter table public.profiles
  add column if not exists can_build_resume boolean not null default false;

-- 2. Single-student Admin RPC to turn Resume Builder ON or OFF
create or replace function public.set_student_resume_permission(
  p_student_id uuid,
  p_allowed boolean
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_allow boolean := coalesce(p_allowed, false);
begin
  if not (select public.is_superuser()) then
    raise exception 'Only administrators can update student Resume Builder permissions.';
  end if;

  update public.profiles
     set can_build_resume = v_allow
   where id = p_student_id
     and role = 'student';

  return v_allow;
end;
$$;

revoke all on function public.set_student_resume_permission(uuid, boolean) from public;
grant execute on function public.set_student_resume_permission(uuid, boolean) to authenticated;

-- 3. Bulk Admin RPC to allow or lock Resume Builder for all or filtered students
create or replace function public.set_all_students_resume_permission(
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
    raise exception 'Only administrators can update bulk Resume Builder permissions.';
  end if;

  if p_student_ids is not null and array_length(p_student_ids, 1) > 0 then
    update public.profiles
       set can_build_resume = v_allow
     where role = 'student'
       and id = any(p_student_ids);
    get diagnostics v_count = row_count;
  else
    update public.profiles
       set can_build_resume = v_allow
     where role = 'student';
    get diagnostics v_count = row_count;
  end if;

  return v_count;
end;
$$;

revoke all on function public.set_all_students_resume_permission(boolean, uuid[]) from public;
grant execute on function public.set_all_students_resume_permission(boolean, uuid[]) to authenticated;

-- 4. Expose can_build_resume alongside existing student fields in get_trainer_student_assignments()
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
        select
          id,
          email,
          full_name,
          role,
          timing,
          coalesce(batch_type, 'weekday') as batch_type,
          trainer_id,
          coalesce(can_review_trainer, false) as can_review_trainer,
          coalesce(can_build_resume, false) as can_build_resume,
          coalesce(classes_completed, false) as classes_completed,
          classes_completed_at
        from public.profiles
        where role = 'student'
      ) s
    ),
    'assignments', (select json_agg(ts) from public.trainer_students ts),
    'enrollments', (
      select json_agg(ce)
      from (
        select
          course_id,
          student_id,
          coalesce(is_completed, false) as is_completed,
          completed_at,
          coalesce(review_allowed, false) as review_allowed
        from public.course_enrollments
      ) ce
    )
  ) into result;
  return result;
end;
$$;

grant execute on function public.get_trainer_student_assignments() to anon, authenticated;

commit;

notify pgrst, 'reload schema';
