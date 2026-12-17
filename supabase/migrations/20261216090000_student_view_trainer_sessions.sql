-- Allow approved students to read daily Login/Logout & Leave attendance status for their trainers
begin;

drop policy if exists "Students view assigned trainer sessions" on public.trainer_sessions;

create policy "Students view assigned trainer sessions"
  on public.trainer_sessions
  for select
  to authenticated
  using (
    exists (
      select 1 from public.profiles me
      where me.id = (select auth.uid())
        and me.role = 'student'
        and me.is_approved = true
        and (
          me.trainer_id = trainer_sessions.trainer_id
          or exists (
            select 1 from public.trainer_students ts
            where ts.student_id = me.id
              and ts.trainer_id = trainer_sessions.trainer_id
          )
          or exists (
            select 1
            from public.course_enrollments ce
            join public.courses c on c.id = ce.course_id
            left join public.profiles tr on tr.id = trainer_sessions.trainer_id
            where ce.student_id = me.id
              and (
                c.trainer_id = trainer_sessions.trainer_id
                or (
                  c.instructor is not null
                  and trim(c.instructor) <> ''
                  and tr.full_name is not null
                  and lower(trim(c.instructor)) = lower(trim(tr.full_name))
                )
              )
          )
          or not exists (
            select 1 from public.trainer_students ts0 where ts0.student_id = me.id
          )
        )
    )
  );

notify pgrst, 'reload schema';

commit;
