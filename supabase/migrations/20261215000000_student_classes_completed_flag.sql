-- Migration: Add student-level class completion tracking (`profiles.classes_completed`)
-- so Admins and Trainers can mark classes completed for ANY student (including students
-- with 0 course_enrollments rows) and keep attendance locked cleanly.

begin;

alter table public.profiles
  add column if not exists classes_completed boolean not null default false,
  add column if not exists classes_completed_at timestamptz;

-- Backfill any student whose enrolled courses are already all marked completed
update public.profiles p
   set classes_completed = true,
       classes_completed_at = coalesce(
         p.classes_completed_at,
         (
           select max(ce.completed_at)
           from public.course_enrollments ce
           where ce.student_id = p.id
         ),
         now()
       )
 where p.role = 'student'
   and exists (
     select 1 from public.course_enrollments ce
     where ce.student_id = p.id and coalesce(ce.is_completed, false) = true
   )
   and not exists (
     select 1 from public.course_enrollments ce2
     where ce2.student_id = p.id and coalesce(ce2.is_completed, false) = false
   );

-- RPC for Admins & Trainers to mark/reopen class completion per course or across all classes
create or replace function public.set_student_classes_completed(
  p_student_id uuid,
  p_completed boolean,
  p_course_id uuid default null
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := now();
  v_done boolean := coalesce(p_completed, false);
  v_has_enrollments boolean := false;
  v_all_done boolean := false;
begin
  if not (select public.is_superuser()) and not (select public.is_trainer()) then
    raise exception 'Only administrators or trainers can update class completion.';
  end if;

  if p_course_id is not null then
    update public.course_enrollments
       set is_completed = v_done,
           completed_at = case when v_done then coalesce(completed_at, v_now) else null end
     where student_id = p_student_id
       and course_id = p_course_id;

    select exists (
      select 1 from public.course_enrollments ce where ce.student_id = p_student_id
    ) into v_has_enrollments;

    if v_has_enrollments then
      select not exists (
        select 1 from public.course_enrollments ce
        where ce.student_id = p_student_id and coalesce(ce.is_completed, false) = false
      ) into v_all_done;
    else
      v_all_done := v_done;
    end if;

    update public.profiles
       set classes_completed = v_all_done,
           classes_completed_at = case when v_all_done then coalesce(classes_completed_at, v_now) else null end
     where id = p_student_id;

    return v_done;
  else
    update public.course_enrollments
       set is_completed = v_done,
           completed_at = case when v_done then coalesce(completed_at, v_now) else null end
     where student_id = p_student_id;

    update public.profiles
       set classes_completed = v_done,
           classes_completed_at = case when v_done then coalesce(classes_completed_at, v_now) else null end
     where id = p_student_id;

    return v_done;
  end if;
end;
$$;

revoke all on function public.set_student_classes_completed(uuid, boolean, uuid) from public;
grant execute on function public.set_student_classes_completed(uuid, boolean, uuid) to authenticated;

-- Include classes_completed and enrollment completion flags in get_trainer_student_assignments()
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
          trainer_id,
          coalesce(can_review_trainer, false) as can_review_trainer,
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
