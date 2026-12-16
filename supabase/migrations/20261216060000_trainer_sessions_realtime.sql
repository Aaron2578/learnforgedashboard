-- Migration: Enable Supabase Realtime for trainer_sessions daily login/logout logs
begin;

do $$
begin
  alter publication supabase_realtime add table public.trainer_sessions;
exception
  when duplicate_object then null;
  when others then null;
end $$;

commit;
