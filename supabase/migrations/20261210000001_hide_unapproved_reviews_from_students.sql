-- Migration: Hide reviews toggled off (can_use_on_dashboard = false) from other students in Supabase RLS

begin;

drop policy if exists "Authenticated users can view trainer reviews" on public.trainer_reviews;
create policy "Authenticated users can view trainer reviews"
  on public.trainer_reviews
  for select
  to authenticated
  using (
    (select public.is_superuser())
    or (select public.is_trainer())
    or can_use_on_dashboard = true
    or student_id = (select auth.uid())
  );

commit;
