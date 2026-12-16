-- Migration: Encrypted Student Credentials (AES-256-GCM at rest) & Admin Audit Logs
begin;

-- 1. Upgrade student_credentials to store AES-256-GCM encrypted_password + email
alter table public.student_credentials
  add column if not exists email text not null default '',
  add column if not exists encrypted_password text not null default '';

update public.student_credentials sc
set email = coalesce(p.email, sc.email)
from public.profiles p
where p.id = sc.student_id
  and coalesce(sc.email, '') = '';

-- Strict RLS: Admins (superuser/admin) may inspect metadata rows; students/trainers have zero access
alter table public.student_credentials enable row level security;

drop policy if exists "Admins manage student credentials" on public.student_credentials;
drop policy if exists "Admins read student credential metadata" on public.student_credentials;
create policy "Admins read student credential metadata"
  on public.student_credentials
  for select
  to authenticated
  using ((select public.is_superuser()));

-- Writes/decrypts go through the Edge Function using service_role + PASSWORD_ENCRYPTION_KEY
revoke insert, update, delete on table public.student_credentials from anon, authenticated;
grant select on table public.student_credentials to authenticated;
grant all on table public.student_credentials to service_role;

-- Drop legacy unencrypted client RPCs so plaintext passwords never pass directly into Postgres tables
drop function if exists public.admin_set_student_password(uuid, text, text);
drop function if exists public.save_own_student_credential(text);
drop function if exists public.record_student_credential_verified(text, text);

-- 2. Service-role-only helper to verify a student's password against auth.users bcrypt hash on Edge Function
create or replace function public.verify_student_password_hash(
  p_email text,
  p_password text
)
returns table (student_id uuid, email text)
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if p_email is null or p_password is null or length(p_password) < 1 then
    return;
  end if;

  return query
  select p.id as student_id, p.email as email
  from auth.users u
  join public.profiles p on p.id = u.id
  where lower(u.email) = lower(trim(p_email))
    and p.role = 'student'
    and u.encrypted_password is not null
    and u.encrypted_password = crypt(p_password, u.encrypted_password)
  limit 1;
end;
$$;

revoke all on function public.verify_student_password_hash(text, text) from public, anon, authenticated;
grant execute on function public.verify_student_password_hash(text, text) to service_role;

-- 3. Credential Audit Log table (tracks every admin reveal, copy, export, and password update)
create table if not exists public.credential_audit_logs (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references public.profiles (id) on delete cascade,
  admin_email text not null default '',
  action text not null check (
    action in (
      'reveal_password',
      'reveal_all_passwords',
      'copy_password',
      'export_csv',
      'export_excel',
      'set_password',
      'bulk_set_passwords'
    )
  ),
  target_student_id uuid references public.profiles (id) on delete set null,
  target_student_ids uuid[],
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_credential_audit_logs_created_at
  on public.credential_audit_logs (created_at desc);

create index if not exists idx_credential_audit_logs_admin
  on public.credential_audit_logs (admin_id, created_at desc);

alter table public.credential_audit_logs enable row level security;

drop policy if exists "Admins read credential audit logs" on public.credential_audit_logs;
create policy "Admins read credential audit logs"
  on public.credential_audit_logs
  for select
  to authenticated
  using ((select public.is_superuser()));

grant select on table public.credential_audit_logs to authenticated;
grant all on table public.credential_audit_logs to service_role;

commit;
