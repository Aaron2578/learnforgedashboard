-- Migration: Add student-to-trainer reviews and allow approved students to view trainer profiles

begin;

-- 1. Allow approved students to select trainer profiles
drop policy if exists "Profiles are visible to their owner, trainers and superusers" on public.profiles;
create policy "Profiles are visible to their owner, trainers and superusers"
  on public.profiles
  for select
  to authenticated
  using (
    id = (select auth.uid())
    or (select public.is_superuser())
    or (select public.is_trainer())
    or (role = 'trainer' and (select public.is_student_approved()))
  );

-- 2. Create trainer_reviews table
create table if not exists public.trainer_reviews (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  student_name text not null default '',
  rating integer not null check (rating >= 1 and rating <= 5),
  review_text text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (trainer_id, student_id)
);

create index if not exists trainer_reviews_trainer_idx on public.trainer_reviews (trainer_id);
create index if not exists trainer_reviews_student_idx on public.trainer_reviews (student_id);

alter table public.trainer_reviews enable row level security;

grant select, insert, update, delete on public.trainer_reviews to authenticated;
grant select on public.trainer_reviews to anon;

drop policy if exists "Authenticated users can view trainer reviews" on public.trainer_reviews;
create policy "Authenticated users can view trainer reviews"
  on public.trainer_reviews
  for select
  to authenticated
  using (true);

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
    )
  );

drop policy if exists "Students can update their own trainer reviews" on public.trainer_reviews;
create policy "Students can update their own trainer reviews"
  on public.trainer_reviews
  for update
  to authenticated
  using (
    (select public.is_superuser())
    or student_id = (select auth.uid())
  )
  with check (
    (select public.is_superuser())
    or student_id = (select auth.uid())
  );

drop policy if exists "Students and superusers can delete trainer reviews" on public.trainer_reviews;
create policy "Students and superusers can delete trainer reviews"
  on public.trainer_reviews
  for delete
  to authenticated
  using (
    (select public.is_superuser())
    or student_id = (select auth.uid())
  );

-- 3. Enable Realtime on trainer_reviews
alter table public.trainer_reviews replica identity full;

do $$
begin
  alter publication supabase_realtime add table public.trainer_reviews;
exception when duplicate_object then
  null;
end $$;

commit;
