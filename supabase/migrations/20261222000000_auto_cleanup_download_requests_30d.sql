-- Automatically delete accepted download requests older than 30 days
-- and ensure admins/staff can manually delete rows from download_requests.

grant delete on public.download_requests to authenticated;

create or replace function public.cleanup_expired_download_requests()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted integer := 0;
begin
  delete from public.download_requests
  where status = 'approved'
    and coalesce(reviewed_at, requested_at) <= now() - interval '30 days';

  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

grant execute on function public.cleanup_expired_download_requests() to authenticated;

-- Statement-level trigger to automatically purge 30+ day old accepted requests on request activity
create or replace function public.trg_fn_cleanup_expired_download_requests()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.download_requests
  where status = 'approved'
    and coalesce(reviewed_at, requested_at) <= now() - interval '30 days';
  return null;
end;
$$;

drop trigger if exists trg_cleanup_expired_download_requests on public.download_requests;
create trigger trg_cleanup_expired_download_requests
  after insert or update on public.download_requests
  for each statement
  execute function public.trg_fn_cleanup_expired_download_requests();

-- Optional nightly schedule if pg_cron extension is enabled in the Supabase project
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('cleanup_expired_download_requests_daily');
  end if;
exception
  when others then null;
end $$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule(
      'cleanup_expired_download_requests_daily',
      '15 3 * * *',
      'select public.cleanup_expired_download_requests();'
    );
  end if;
exception
  when others then null;
end $$;
