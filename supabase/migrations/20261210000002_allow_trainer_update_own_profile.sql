-- Migration: Allow authenticated trainers (and students) to update their own profile name/timing without changing role or approval status

begin;

-- 1. Recursion-free helpers to read current role and approval status for auth.uid()
create or replace function public.current_profile_role()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p.role from public.profiles p where p.id = (select auth.uid()) limit 1;
$$;

create or replace function public.current_profile_approved()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(p.is_approved, false) from public.profiles p where p.id = (select auth.uid()) limit 1;
$$;

revoke all on function public.current_profile_role() from public;
grant execute on function public.current_profile_role() to authenticated;

revoke all on function public.current_profile_approved() from public;
grant execute on function public.current_profile_approved() to authenticated;

-- 2. Allow users (students & trainers) to update their own profile details safely (cannot change role or approval status)
drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles
  for update
  to authenticated
  using (id = (select auth.uid()))
  with check (
    id = (select auth.uid())
    and role = (select public.current_profile_role())
    and is_approved = (select public.current_profile_approved())
  );

-- 3. Explicit RPC helper for trainers (or admins) updating own name & shift timing
create or replace function public.update_own_trainer_profile(
  p_full_name text,
  p_timing text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := (select auth.uid());
  v_clean_name text := btrim(coalesce(p_full_name, ''));
  v_clean_timing text := btrim(coalesce(p_timing, ''));
begin
  if v_uid is null then
    raise exception 'Not authenticated.';
  end if;
  if v_clean_name = '' then
    raise exception 'Full name is required.';
  end if;
  if not (select public.is_trainer()) and not (select public.is_superuser()) then
    raise exception 'Only instructors or admins can update a trainer profile.';
  end if;

  update public.profiles
     set full_name = v_clean_name,
         timing = v_clean_timing
   where id = v_uid;

  return jsonb_build_object(
    'id', v_uid,
    'full_name', v_clean_name,
    'timing', v_clean_timing
  );
end;
$$;

revoke all on function public.update_own_trainer_profile(text, text) from public;
grant execute on function public.update_own_trainer_profile(text, text) to authenticated;

commit;
