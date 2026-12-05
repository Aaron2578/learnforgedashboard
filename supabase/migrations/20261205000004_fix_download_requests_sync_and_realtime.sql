-- Migration: Ensure admin/staff download request approval, student note requests, RLS, and Realtime work end-to-end

begin;

-- 1. Ensure helper functions recognize both superuser and admin roles cleanly
create or replace function public.is_superuser()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role in ('superuser', 'admin')
  );
$$;

revoke all on function public.is_superuser() from public;
grant execute on function public.is_superuser() to authenticated;

create or replace function public.is_trainer()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'trainer'
  );
$$;

revoke all on function public.is_trainer() from public;
grant execute on function public.is_trainer() to authenticated;

-- 2. Ensure note_id support and target constraints exist on public.download_requests
alter table public.download_requests
  add column if not exists note_id uuid references public.student_notes (id) on delete cascade;

do $$
declare
  v_conname text;
begin
  for v_conname in
    select c.conname
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'download_requests'
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ilike '%material_id%'
  loop
    execute format('alter table public.download_requests drop constraint if exists %I', v_conname);
  end loop;
end $$;

alter table public.download_requests
  add constraint download_requests_target_check
  check (material_id is not null or assessment_id is not null or note_id is not null);

create unique index if not exists download_requests_student_material_idx
  on public.download_requests (student_id, material_id)
  where material_id is not null;

create unique index if not exists download_requests_student_assessment_idx
  on public.download_requests (student_id, assessment_id)
  where assessment_id is not null;

create unique index if not exists download_requests_student_note_idx
  on public.download_requests (student_id, note_id)
  where note_id is not null;

-- 3. Drop overloaded 3-arg version so 4-arg version resolves unambiguously in PostgREST
drop function if exists public.request_download(uuid, uuid, text);
drop function if exists public.request_download(uuid, uuid, text, uuid);

create or replace function public.request_download(
  p_material_id uuid default null,
  p_assessment_id uuid default null,
  p_reason text default '',
  p_note_id uuid default null
)
returns public.download_requests
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_student_id uuid := auth.uid();
  v_rec public.download_requests;
begin
  if v_student_id is null then
    raise exception 'You must be signed in to request a download.';
  end if;
  if not (select public.is_student_approved())
     and not (select public.is_superuser())
     and not (select public.is_trainer()) then
    raise exception 'Your account is pending administrator approval.';
  end if;
  if p_material_id is null and p_assessment_id is null and p_note_id is null then
    raise exception 'Specify a material, note, or assessment to request.';
  end if;

  if p_material_id is not null then
    insert into public.download_requests (student_id, material_id, reason, status, requested_at)
    values (v_student_id, p_material_id, coalesce(p_reason, ''), 'pending', now())
    on conflict (student_id, material_id) where material_id is not null
    do update set
      status = case when public.download_requests.status = 'approved' then 'approved' else 'pending' end,
      reason = coalesce(nullif(excluded.reason, ''), public.download_requests.reason),
      requested_at = now()
    returning * into v_rec;
  elsif p_note_id is not null then
    insert into public.download_requests (student_id, note_id, reason, status, requested_at)
    values (v_student_id, p_note_id, coalesce(p_reason, ''), 'pending', now())
    on conflict (student_id, note_id) where note_id is not null
    do update set
      status = case when public.download_requests.status = 'approved' then 'approved' else 'pending' end,
      reason = coalesce(nullif(excluded.reason, ''), public.download_requests.reason),
      requested_at = now()
    returning * into v_rec;
  else
    insert into public.download_requests (student_id, assessment_id, reason, status, requested_at)
    values (v_student_id, p_assessment_id, coalesce(p_reason, ''), 'pending', now())
    on conflict (student_id, assessment_id) where assessment_id is not null
    do update set
      status = case when public.download_requests.status = 'approved' then 'approved' else 'pending' end,
      reason = coalesce(nullif(excluded.reason, ''), public.download_requests.reason),
      requested_at = now()
    returning * into v_rec;
  end if;

  return v_rec;
end;
$$;

revoke all on function public.request_download(uuid, uuid, text, uuid) from public;
grant execute on function public.request_download(uuid, uuid, text, uuid) to authenticated;

-- 4. Recreate review_download_request allowing superuser, admin, and trainer
create or replace function public.review_download_request(
  p_request_id uuid,
  p_status text,
  p_notes text default ''
)
returns public.download_requests
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_rec public.download_requests;
begin
  if not (select public.is_superuser()) and not (select public.is_trainer()) then
    raise exception 'Staff (superuser, admin, or trainer) access required.';
  end if;

  if p_status not in ('approved', 'rejected', 'revoked', 'pending') then
    raise exception 'Invalid status: %', p_status;
  end if;

  update public.download_requests
  set status = p_status,
      admin_notes = coalesce(p_notes, admin_notes),
      reviewed_by = (select auth.uid()),
      reviewed_at = now()
  where id = p_request_id
  returning * into v_rec;

  if not found then
    raise exception 'Download request not found.';
  end if;

  return v_rec;
end;
$$;

revoke all on function public.review_download_request(uuid, text, text) from public;
grant execute on function public.review_download_request(uuid, text, text) to authenticated;

-- 5. Clean non-recursive RLS policies on download_requests
alter table public.download_requests enable row level security;
grant select, insert, update, delete on public.download_requests to authenticated;

drop policy if exists "Superusers manage all download requests" on public.download_requests;
drop policy if exists "Staff manage all download requests" on public.download_requests;
drop policy if exists "Trainers manage download requests" on public.download_requests;
drop policy if exists "Students view their own download requests" on public.download_requests;
drop policy if exists "Approved students can submit download requests" on public.download_requests;
drop policy if exists "Students view own download requests" on public.download_requests;
drop policy if exists "Approved students insert own download requests" on public.download_requests;
drop policy if exists "Approved students update own download requests" on public.download_requests;

create policy "Staff manage all download requests"
  on public.download_requests for all to authenticated
  using ((select public.is_superuser()) or (select public.is_trainer()))
  with check ((select public.is_superuser()) or (select public.is_trainer()));

create policy "Students view own download requests"
  on public.download_requests for select to authenticated
  using (student_id = (select auth.uid()) or (select public.is_superuser()) or (select public.is_trainer()));

create policy "Approved students insert own download requests"
  on public.download_requests for insert to authenticated
  with check (
    student_id = (select auth.uid())
    and (select public.is_student_approved())
    and status = 'pending'
  );

create policy "Approved students update own download requests"
  on public.download_requests for update to authenticated
  using (
    student_id = (select auth.uid())
    and (select public.is_student_approved())
  )
  with check (
    student_id = (select auth.uid())
    and status = 'pending'
  );

-- 6. Safely ensure download_requests and related tables are in supabase_realtime publication
alter table public.download_requests replica identity full;
alter table public.student_notifications replica identity full;
alter table public.material_recipients replica identity full;
alter table public.student_notes replica identity full;
alter table public.course_materials replica identity full;

do $$ begin
  alter publication supabase_realtime add table public.download_requests;
exception when duplicate_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.student_notifications;
exception when duplicate_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.material_recipients;
exception when duplicate_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.student_notes;
exception when duplicate_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.course_materials;
exception when duplicate_object then null; end $$;

commit;
