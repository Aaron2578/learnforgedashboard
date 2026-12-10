-- Migration: Enforce one-time-only student review per trainer (only superusers/admins can edit or delete reviews)

begin;

-- 1. Helper to check if current student already reviewed a specific trainer (by trainer_id or trainer_name)
create or replace function public.has_student_reviewed_trainer(p_trainer_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.trainer_reviews tr
    where tr.student_id = (select auth.uid())
      and (
        (p_trainer_id is not null and tr.trainer_id = p_trainer_id)
        or (
          p_trainer_id is not null
          and exists (
            select 1
            from public.profiles p
            where p.id = p_trainer_id
              and coalesce(p.full_name, '') <> ''
              and lower(trim(tr.trainer_name)) = lower(trim(p.full_name))
          )
        )
      )
  );
$$;

revoke all on function public.has_student_reviewed_trainer(uuid) from public;
grant execute on function public.has_student_reviewed_trainer(uuid) to authenticated;

-- 2. INSERT: Approved + permitted students can insert at most ONE review per trainer; superusers can always insert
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
      and not (select public.has_student_reviewed_trainer(trainer_id))
    )
  );

-- 3. UPDATE: Only admins (superusers) can edit/update reviews once submitted
drop policy if exists "Students can update their own trainer reviews" on public.trainer_reviews;
drop policy if exists "Only superusers can update trainer reviews" on public.trainer_reviews;
create policy "Only superusers can update trainer reviews"
  on public.trainer_reviews
  for update
  to authenticated
  using ((select public.is_superuser()))
  with check ((select public.is_superuser()));

-- 4. DELETE: Only admins (superusers) can delete reviews (prevents delete + re-review bypass by students)
drop policy if exists "Students and superusers can delete trainer reviews" on public.trainer_reviews;
drop policy if exists "Only superusers can delete trainer reviews" on public.trainer_reviews;
create policy "Only superusers can delete trainer reviews"
  on public.trainer_reviews
  for delete
  to authenticated
  using ((select public.is_superuser()));

commit;
