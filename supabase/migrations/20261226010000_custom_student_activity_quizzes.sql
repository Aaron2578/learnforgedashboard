begin;

create table public.student_activity_quizzes (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 1 and 120),
  description text not null default '',
  questions jsonb not null check (
    case
      when jsonb_typeof(questions) = 'array'
        then jsonb_array_length(questions) between 1 and 50
      else false
    end
  ),
  published boolean not null default false,
  created_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index student_activity_quizzes_published_created_idx
  on public.student_activity_quizzes (published, created_at desc);
create index student_activity_quizzes_created_by_idx
  on public.student_activity_quizzes (created_by);

alter table public.student_activity_quizzes enable row level security;

grant select, insert, update, delete
  on public.student_activity_quizzes to authenticated;

create policy "Users view published activity quizzes and their own drafts"
  on public.student_activity_quizzes
  for select
  to authenticated
  using (
    published
    or created_by = (select auth.uid())
    or (select public.is_superuser())
  );

create policy "Trainers and admins create activity quizzes"
  on public.student_activity_quizzes
  for insert
  to authenticated
  with check (
    created_by = (select auth.uid())
    and ((select public.is_trainer()) or (select public.is_superuser()))
  );

create policy "Quiz owners and admins update activity quizzes"
  on public.student_activity_quizzes
  for update
  to authenticated
  using (
    (created_by = (select auth.uid()) and (select public.is_trainer()))
    or (select public.is_superuser())
  )
  with check (
    (created_by = (select auth.uid()) and (select public.is_trainer()))
    or (select public.is_superuser())
  );

create policy "Quiz owners and admins delete activity quizzes"
  on public.student_activity_quizzes
  for delete
  to authenticated
  using (
    (created_by = (select auth.uid()) and (select public.is_trainer()))
    or (select public.is_superuser())
  );

commit;
