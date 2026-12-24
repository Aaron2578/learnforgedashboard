begin;

create table if not exists public.assignment_download_permissions (
  assignment_id uuid not null references public.assignments (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  can_download boolean not null default false,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (assignment_id, student_id)
);

alter table public.assignment_download_permissions enable row level security;

drop policy if exists "Admins manage assignment download permissions"
  on public.assignment_download_permissions;
create policy "Admins manage assignment download permissions"
  on public.assignment_download_permissions
  for all to authenticated
  using ((select public.is_superuser()))
  with check ((select public.is_superuser()));

drop policy if exists "Students view their assignment download permissions"
  on public.assignment_download_permissions;
create policy "Students view their assignment download permissions"
  on public.assignment_download_permissions
  for select to authenticated
  using (
    student_id = (select auth.uid())
    and (select public.is_student_approved())
  );

grant select, insert, update, delete
  on public.assignment_download_permissions to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1
       from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'assignment_download_permissions'
     ) then
    alter publication supabase_realtime
      add table public.assignment_download_permissions;
  end if;
end $$;

notify pgrst, 'reload schema';
commit;
