-- Add Weekday (Mon-Sat classes) / Weekend (Sat-Sun classes & attendance) batch_type on student profiles
begin;

alter table public.profiles
  add column if not exists batch_type text not null default 'weekday';

alter table public.profiles
  drop constraint if exists profiles_batch_type_check;

alter table public.profiles
  add constraint profiles_batch_type_check
  check (batch_type in ('weekday', 'weekend'));

update public.profiles
set batch_type = case
  when lower(coalesce(timing, '')) like '%weekend%' then 'weekend'
  else coalesce(nullif(lower(trim(batch_type)), ''), 'weekday')
end
where role = 'student';

-- Include batch_type in get_trainer_student_assignments RPC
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
        select id, email, full_name, role, timing, coalesce(batch_type, 'weekday') as batch_type, trainer_id, coalesce(can_review_trainer, false) as can_review_trainer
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

notify pgrst, 'reload schema';

commit;
