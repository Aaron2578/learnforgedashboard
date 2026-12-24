begin;

alter table public.download_requests
  add column if not exists note_id uuid references public.student_notes (id) on delete cascade;

do $$
declare
  v_conname text;
begin
  for v_conname in
    select c.conname
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'download_requests'
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ilike '%material_id%'
  loop
    execute format('alter table public.download_requests drop constraint if exists %I', v_conname);
  end loop;
end $$;

alter table public.download_requests
  add constraint download_requests_target_check
  check (material_id is not null or assessment_id is not null or note_id is not null);

create unique index if not exists download_requests_student_note_idx
  on public.download_requests (student_id, note_id)
  where note_id is not null;

drop function if exists public.request_download(uuid, uuid, text);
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
    insert into public.download_requests (student_id, material_id, reason, status, requested_at)
    values (v_student_id, p_material_id, coalesce(p_reason, ''), 'pending', now())
    on conflict (student_id, material_id) where material_id is not null
    do update set
      status = case when public.download_requests.status = 'approved' then 'approved' else 'pending' end,
      reason = coalesce(nullif(excluded.reason, ''), public.download_requests.reason),
      requested_at = now()
    returning * into v_rec;
  elsif p_note_id is not null then
    insert into public.download_requests (student_id, note_id, reason, status, requested_at)
    values (v_student_id, p_note_id, coalesce(p_reason, ''), 'pending', now())
    on conflict (student_id, note_id) where note_id is not null
    do update set
      status = case when public.download_requests.status = 'approved' then 'approved' else 'pending' end,
      reason = coalesce(nullif(excluded.reason, ''), public.download_requests.reason),
      requested_at = now()
    returning * into v_rec;
  else
    insert into public.download_requests (student_id, assessment_id, reason, status, requested_at)
    values (v_student_id, p_assessment_id, coalesce(p_reason, ''), 'pending', now())
    on conflict (student_id, assessment_id) where assessment_id is not null
    do update set
      status = case when public.download_requests.status = 'approved' then 'approved' else 'pending' end,
      reason = coalesce(nullif(excluded.reason, ''), public.download_requests.reason),
      requested_at = now()
    returning * into v_rec;
  end if;

  return v_rec;
end;
$$;

revoke all on function public.request_download(uuid, uuid, text, uuid) from public;
grant execute on function public.request_download(uuid, uuid, text, uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
