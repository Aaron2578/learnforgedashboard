begin;

create table public.student_activity_quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.student_activity_quizzes (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  student_name text not null,
  score integer not null check (score >= 0),
  total_questions integer not null check (total_questions > 0 and score <= total_questions),
  completed_at timestamptz not null default now()
);

create index student_activity_quiz_attempts_quiz_completed_idx
  on public.student_activity_quiz_attempts (quiz_id, completed_at desc);
create index student_activity_quiz_attempts_student_idx
  on public.student_activity_quiz_attempts (student_id, completed_at desc);

create or replace function public.capture_activity_quiz_attempt_student_name()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  select coalesce(nullif(trim(full_name), ''), email)
    into new.student_name
  from public.profiles
  where id = new.student_id;

  if new.student_name is null then
    raise exception 'Could not resolve the student profile for this quiz attempt.';
  end if;

  return new;
end;
$$;

revoke all on function public.capture_activity_quiz_attempt_student_name() from public;

create trigger capture_activity_quiz_attempt_student_name
  before insert on public.student_activity_quiz_attempts
  for each row
  execute function public.capture_activity_quiz_attempt_student_name();

alter table public.student_activity_quiz_attempts enable row level security;

grant select on public.student_activity_quiz_attempts to authenticated;
grant insert (id, quiz_id, student_id, score, total_questions)
  on public.student_activity_quiz_attempts to authenticated;

create policy "Students and quiz owners view activity quiz attempts"
  on public.student_activity_quiz_attempts
  for select
  to authenticated
  using (
    student_id = (select auth.uid())
    or (select public.is_superuser())
    or (
      (select public.is_trainer())
      and exists (
        select 1
        from public.student_activity_quizzes q
        where q.id = quiz_id
          and q.created_by = (select auth.uid())
      )
    )
  );

create policy "Approved students submit attempts for published quizzes"
  on public.student_activity_quiz_attempts
  for insert
  to authenticated
  with check (
    student_id = (select auth.uid())
    and (select public.is_student_approved())
    and exists (
      select 1
      from public.student_activity_quizzes q
      where q.id = quiz_id
        and q.published
        and jsonb_array_length(q.questions) = total_questions
    )
  );

commit;
