-- Migration: Add assignment student submission storage option & notification support
begin;

alter table public.assignments
  add column if not exists store_submission_in_storage boolean not null default true,
  add column if not exists submission_mode text not null default 'both';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'assignments_submission_mode_check'
  ) then
    alter table public.assignments
      add constraint assignments_submission_mode_check
      check (submission_mode in ('both', 'file', 'link'));
  end if;
end $$;

-- Ensure assignment_submissions is included in supabase_realtime publication for live upload notifications
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.assignment_submissions;
    exception when duplicate_object then
      null;
    end;
  end if;
end $$;

commit;
