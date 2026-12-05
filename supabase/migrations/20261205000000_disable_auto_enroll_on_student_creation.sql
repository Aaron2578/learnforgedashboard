-- Migration: Disable automatic course enrollment and automatic assignment/test targeting
-- when student accounts are created or approved.
-- Admins manually assign/enter courses after accepting a student, unlocking content and credentials.

begin;

-- 1. Drop automatic course enrollment trigger on profiles creation/approval
drop trigger if exists trg_auto_enroll_student on public.profiles;

create or replace function public.handle_auto_enroll_student()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- Disabled: courses must be added manually by an administrator or trainer.
  return new;
end;
$$;

-- 2. Drop automatic assignment/assessment targeting trigger on student approval
drop trigger if exists on_student_approval_assign_coursework on public.profiles;

create or replace function public.auto_assign_approved_student()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- Disabled: coursework and tests are only accessible once courses/permissions are manually assigned.
  return new;
end;
$$;

commit;
