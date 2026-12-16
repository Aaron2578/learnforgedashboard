-- Migration: Encrypted Trainer Credentials Vault (AES-256-GCM at rest)
begin;

create table if not exists public.trainer_credentials (
  trainer_id uuid primary key references public.profiles (id) on delete cascade,
  trainer_code text,
  email text not null default '',
  encrypted_password text not null default '',
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.trainer_credentials enable row level security;

drop policy if exists "Admins read trainer credential metadata" on public.trainer_credentials;
create policy "Admins read trainer credential metadata"
  on public.trainer_credentials
  for select
  to authenticated
  using ((select public.is_superuser()));

revoke insert, update, delete on table public.trainer_credentials from anon, authenticated;
grant select on table public.trainer_credentials to authenticated;
grant all on table public.trainer_credentials to service_role;

-- Service-role-only helper to verify a student or trainer password against auth.users bcrypt hash
create or replace function public.verify_user_password_hash(
  p_email text,
  p_password text
)
returns table (user_id uuid, email text, role text)
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if p_email is null or p_password is null or length(p_password) < 1 then
    return;
  end if;

  return query
  select p.id as user_id, p.email as email, p.role as role
  from auth.users u
  join public.profiles p on p.id = u.id
  where lower(u.email) = lower(trim(p_email))
    and p.role in ('student', 'trainer')
    and u.encrypted_password is not null
    and u.encrypted_password = crypt(p_password, u.encrypted_password)
  limit 1;
end;
$$;

revoke all on function public.verify_user_password_hash(text, text) from public, anon, authenticated;
grant execute on function public.verify_user_password_hash(text, text) to service_role;

do $$
begin
  alter publication supabase_realtime add table public.trainer_credentials;
exception
  when duplicate_object then null;
  when others then null;
end $$;

notify pgrst, 'reload schema';

commit;
