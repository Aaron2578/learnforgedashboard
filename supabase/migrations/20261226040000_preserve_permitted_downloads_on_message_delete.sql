-- Keep permitted note/material downloads approved even when an admin deletes
-- or auto-cleans the student's download request message from the requests list.
begin;

alter table public.download_requests
  add column if not exists request_hidden boolean not null default false,
  add column if not exists archived_at timestamptz;

create index if not exists download_requests_visible_status_idx
  on public.download_requests (request_hidden, status, requested_at desc);

-- Delete request message:
-- - If status = 'approved', archive/hide the request message & clear reason while preserving approved access.
-- - Otherwise (pending/rejected/revoked), delete the row completely.
create or replace function public.delete_download_request_message(p_request_id uuid)
returns text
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

  select * into v_rec
  from public.download_requests
  where id = p_request_id;

  if not found then
    raise exception 'Download request not found.';
  end if;

  if v_rec.status = 'approved' then
    update public.download_requests
    set request_hidden = true,
        reason = '',
        archived_at = coalesce(archived_at, now())
    where id = p_request_id;
    return 'archived';
  end if;

  delete from public.download_requests
  where id = p_request_id;

  return 'deleted';
end;
$$;

revoke all on function public.delete_download_request_message(uuid) from public;
grant execute on function public.delete_download_request_message(uuid) to authenticated;

-- Update 30-day auto-cleanup so accepted requests clear their request message
-- without revoking the student's approved download permission.
create or replace function public.cleanup_expired_download_requests()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_archived integer := 0;
begin
  update public.download_requests
  set request_hidden = true,
      reason = '',
      archived_at = coalesce(archived_at, now())
  where status = 'approved'
    and coalesce(request_hidden, false) = false
    and coalesce(reviewed_at, requested_at) <= now() - interval '30 days';

  get diagnostics v_archived = row_count;
  return v_archived;
end;
$$;

create or replace function public.trg_fn_cleanup_expired_download_requests()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if pg_trigger_depth() > 1 then
    return null;
  end if;

  update public.download_requests
  set request_hidden = true,
      reason = '',
      archived_at = coalesce(archived_at, now())
  where status = 'approved'
    and coalesce(request_hidden, false) = false
    and coalesce(reviewed_at, requested_at) <= now() - interval '30 days';

  return null;
end;
$$;

-- Re-sync request_download so re-requesting un-hides pending requests,
-- while already-approved downloads always preserve status = 'approved'.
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
    insert into public.download_requests (student_id, material_id, reason, status, requested_at, request_hidden, archived_at)
    values (v_student_id, p_material_id, coalesce(p_reason, ''), 'pending', now(), false, null)
    on conflict (student_id, material_id) where material_id is not null
    do update set
      status = case when public.download_requests.status = 'approved' then 'approved' else 'pending' end,
      reason = coalesce(nullif(excluded.reason, ''), public.download_requests.reason),
      requested_at = now(),
      request_hidden = case when public.download_requests.status = 'approved' then public.download_requests.request_hidden else false end,
      archived_at = case when public.download_requests.status = 'approved' then public.download_requests.archived_at else null end
    returning * into v_rec;
  elsif p_note_id is not null then
    insert into public.download_requests (student_id, note_id, reason, status, requested_at, request_hidden, archived_at)
    values (v_student_id, p_note_id, coalesce(p_reason, ''), 'pending', now(), false, null)
    on conflict (student_id, note_id) where note_id is not null
    do update set
      status = case when public.download_requests.status = 'approved' then 'approved' else 'pending' end,
      reason = coalesce(nullif(excluded.reason, ''), public.download_requests.reason),
      requested_at = now(),
      request_hidden = case when public.download_requests.status = 'approved' then public.download_requests.request_hidden else false end,
      archived_at = case when public.download_requests.status = 'approved' then public.download_requests.archived_at else null end
    returning * into v_rec;
  else
    insert into public.download_requests (student_id, assessment_id, reason, status, requested_at, request_hidden, archived_at)
    values (v_student_id, p_assessment_id, coalesce(p_reason, ''), 'pending', now(), false, null)
    on conflict (student_id, assessment_id) where assessment_id is not null
    do update set
      status = case when public.download_requests.status = 'approved' then 'approved' else 'pending' end,
      reason = coalesce(nullif(excluded.reason, ''), public.download_requests.reason),
      requested_at = now(),
      request_hidden = case when public.download_requests.status = 'approved' then public.download_requests.request_hidden else false end,
      archived_at = case when public.download_requests.status = 'approved' then public.download_requests.archived_at else null end
    returning * into v_rec;
  end if;

  return v_rec;
end;
$$;

revoke all on function public.request_download(uuid, uuid, text, uuid) from public;
grant execute on function public.request_download(uuid, uuid, text, uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
