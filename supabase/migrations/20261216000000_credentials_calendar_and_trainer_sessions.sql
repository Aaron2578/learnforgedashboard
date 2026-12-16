-- Migration: Admin Student Credentials Vault, Trainer Login/Logout Session Logs, and Campus Calendar Events
begin;

create extension if not exists pgcrypto;

-- Ensure is_superuser recognizes both superuser and admin roles cleanly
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

-- 1. Admin-only Student Credentials vault (strictly restricted to superuser/admin roles)
create table if not exists public.student_credentials (
  student_id uuid primary key references public.profiles (id) on delete cascade,
  student_code text,
  password_plain text not null default '',
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.student_credentials enable row level security;

drop policy if exists "Admins manage student credentials" on public.student_credentials;
create policy "Admins manage student credentials"
  on public.student_credentials
  for all
  to authenticated
  using ((select public.is_superuser()))
  with check ((select public.is_superuser()));

-- 1b. Admin RPC: Set or reset a student's login password directly in auth.users & student_credentials
create or replace function public.admin_set_student_password(
  p_student_id uuid,
  p_password text,
  p_student_code text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_role text;
begin
  if not (select public.is_superuser()) then
    raise exception 'Administrator access is required to set student passwords.';
  end if;

  if p_student_id is null then
    raise exception 'Student ID is required.';
  end if;

  if p_password is null or length(p_password) < 6 then
    raise exception 'Password must be at least 6 characters long.';
  end if;

  select role into v_role
  from public.profiles
  where id = p_student_id;

  if v_role is null then
    raise exception 'Student profile not found.';
  end if;

  if v_role <> 'student' then
    raise exception 'Password reset here is restricted to student accounts.';
  end if;

  update auth.users
  set encrypted_password = crypt(p_password, gen_salt('bf')),
      email_confirmed_at = coalesce(email_confirmed_at, now()),
      updated_at = now()
  where id = p_student_id;

  insert into public.student_credentials (
    student_id,
    student_code,
    password_plain,
    updated_by,
    updated_at
  )
  values (
    p_student_id,
    nullif(trim(coalesce(p_student_code, '')), ''),
    p_password,
    (select auth.uid()),
    now()
  )
  on conflict (student_id) do update
    set student_code = coalesce(nullif(trim(coalesce(p_student_code, '')), ''), public.student_credentials.student_code),
        password_plain = excluded.password_plain,
        updated_by = (select auth.uid()),
        updated_at = now();

  return jsonb_build_object('success', true, 'student_id', p_student_id);
end;
$$;

revoke all on function public.admin_set_student_password(uuid, text, text) from public;
grant execute on function public.admin_set_student_password(uuid, text, text) to authenticated;

-- 1c. Student self-service RPC: Record own password into student_credentials when signing up / setting password
create or replace function public.save_own_student_credential(p_password text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid;
  v_role text;
begin
  v_uid := (select auth.uid());
  if v_uid is null or p_password is null or length(p_password) < 1 then
    return false;
  end if;

  select role into v_role
  from public.profiles
  where id = v_uid;

  if v_role <> 'student' then
    return false;
  end if;

  insert into public.student_credentials (
    student_id,
    password_plain,
    updated_by,
    updated_at
  )
  values (v_uid, p_password, v_uid, now())
  on conflict (student_id) do update
    set password_plain = excluded.password_plain,
        updated_by = v_uid,
        updated_at = now();

  return true;
end;
$$;

revoke all on function public.save_own_student_credential(text) from public;
grant execute on function public.save_own_student_credential(text) to authenticated;

-- 1d. Cryptographically verified student credential sync for signup/sign-in before or after session attach
create or replace function public.record_student_credential_verified(
  p_email text,
  p_password text
)
returns boolean
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_user_id uuid;
  v_enc text;
  v_role text;
begin
  if p_email is null or p_password is null or length(p_password) < 1 then
    return false;
  end if;

  select id, encrypted_password
  into v_user_id, v_enc
  from auth.users
  where lower(email) = lower(trim(p_email))
  limit 1;

  if v_user_id is null or v_enc is null then
    return false;
  end if;

  -- Require exact bcrypt match against auth.users before recording
  if v_enc <> crypt(p_password, v_enc) then
    return false;
  end if;

  select role into v_role
  from public.profiles
  where id = v_user_id;

  if v_role is distinct from 'student' then
    return false;
  end if;

  insert into public.student_credentials (
    student_id,
    password_plain,
    updated_by,
    updated_at
  )
  values (v_user_id, p_password, v_user_id, now())
  on conflict (student_id) do update
    set password_plain = excluded.password_plain,
        updated_by = v_user_id,
        updated_at = now();

  return true;
end;
$$;

revoke all on function public.record_student_credential_verified(text, text) from public;
grant execute on function public.record_student_credential_verified(text, text) to anon, authenticated;

-- 2. Trainer Login / Logout session logs for Admin Reports
create table if not exists public.trainer_sessions (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles (id) on delete cascade,
  login_at timestamptz not null default now(),
  logout_at timestamptz,
  duration_seconds integer,
  user_agent text,
  created_at timestamptz not null default now()
);

create index if not exists idx_trainer_sessions_trainer_login
  on public.trainer_sessions (trainer_id, login_at desc);

alter table public.trainer_sessions enable row level security;

drop policy if exists "Admins view and manage trainer sessions" on public.trainer_sessions;
create policy "Admins view and manage trainer sessions"
  on public.trainer_sessions
  for all
  to authenticated
  using ((select public.is_superuser()))
  with check ((select public.is_superuser()));

drop policy if exists "Trainers view own sessions" on public.trainer_sessions;
create policy "Trainers view own sessions"
  on public.trainer_sessions
  for select
  to authenticated
  using (
    trainer_id = (select auth.uid())
    and (select public.is_trainer())
  );

drop policy if exists "Trainers insert own sessions" on public.trainer_sessions;
create policy "Trainers insert own sessions"
  on public.trainer_sessions
  for insert
  to authenticated
  with check (
    trainer_id = (select auth.uid())
    and (select public.is_trainer())
  );

drop policy if exists "Trainers update own sessions" on public.trainer_sessions;
create policy "Trainers update own sessions"
  on public.trainer_sessions
  for update
  to authenticated
  using (
    trainer_id = (select auth.uid())
    and (select public.is_trainer())
  )
  with check (
    trainer_id = (select auth.uid())
    and (select public.is_trainer())
  );

-- 3. Campus Calendar Events (supports categories, trainer assignment, and batch filtering)
create table if not exists public.campus_events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  event_date date not null,
  event_time text not null default '',
  location text not null default '',
  category text not null default 'Class Session',
  trainer_id uuid references public.profiles (id) on delete set null,
  trainer_name text not null default '',
  batch text not null default '',
  description text not null default '',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_campus_events_date
  on public.campus_events (event_date asc);

alter table public.campus_events enable row level security;

drop policy if exists "Admins manage campus events" on public.campus_events;
create policy "Admins manage campus events"
  on public.campus_events
  for all
  to authenticated
  using ((select public.is_superuser()))
  with check ((select public.is_superuser()));

drop policy if exists "Authenticated users read campus events" on public.campus_events;
create policy "Authenticated users read campus events"
  on public.campus_events
  for select
  to authenticated
  using (true);

-- Explicit SQL table grants so RLS policies can be evaluated for authenticated & service_role
grant select, insert, update, delete on table public.student_credentials to authenticated, service_role;
grant select, insert, update, delete on table public.trainer_sessions to authenticated, service_role;
grant select, insert, update, delete on table public.campus_events to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;

do $$
begin
  alter publication supabase_realtime add table public.student_credentials;
exception
  when duplicate_object then null;
  when others then null;
end $$;

commit;
