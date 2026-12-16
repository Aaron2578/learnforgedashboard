-- Migration: Daily Trainer Session Status (Present, Week Off, Sick Leave, Casual Leave, Half Day, Permission)
begin;

alter table public.trainer_sessions
  add column if not exists attendance_date date not null default current_date,
  add column if not exists session_status text not null default 'present',
  add column if not exists note text not null default '',
  add column if not exists marked_by uuid references public.profiles (id) on delete set null;

-- Update check constraint idempotently
do $$
begin
  alter table public.trainer_sessions drop constraint if exists trainer_sessions_session_status_check;
  alter table public.trainer_sessions
    add constraint trainer_sessions_session_status_check
    check (session_status in ('present', 'week_off', 'sick_leave', 'casual_leave', 'half_day', 'permission'));
exception
  when others then null;
end $$;

-- Allow login_at to be null for full-day Week Off / Sick Leave / Casual Leave rows
alter table public.trainer_sessions
  alter column login_at drop not null;

update public.trainer_sessions
set attendance_date = coalesce((login_at at time zone 'Asia/Kolkata')::date, current_date)
where attendance_date is null or login_at is not null;

create index if not exists idx_trainer_sessions_date_order
  on public.trainer_sessions (attendance_date desc, login_at desc nulls last);

notify pgrst, 'reload schema';

commit;
