-- Add 'leave' option to trainer_sessions.session_status constraint
begin;

alter table public.trainer_sessions
  drop constraint if exists trainer_sessions_session_status_check;

alter table public.trainer_sessions
  add constraint trainer_sessions_session_status_check
  check (session_status in ('present', 'leave', 'week_off', 'sick_leave', 'casual_leave', 'half_day', 'permission'));

notify pgrst, 'reload schema';

commit;
