-- Migration: Complete DB table & bucket storage breakdown RPC for Admin Storage Explorer
begin;

create or replace function public.admin_get_db_storage_breakdown()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_rec record;
  v_count bigint;
  v_tables jsonb := '[]'::jsonb;
  v_buckets jsonb := '[]'::jsonb;
begin
  if auth.uid() is not null and not (select public.is_superuser()) then
    raise exception 'Administrator access is required.';
  end if;

  for v_rec in
    select
      c.relname as table_name,
      pg_total_relation_size(c.oid) as total_bytes,
      pg_relation_size(c.oid) as table_bytes,
      pg_indexes_size(c.oid) as index_bytes
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'r'
    order by pg_total_relation_size(c.oid) desc, c.relname asc
  loop
    execute format('select count(*) from public.%I', v_rec.table_name) into v_count;
    v_tables := v_tables || jsonb_build_array(
      jsonb_build_object(
        'table_name', v_rec.table_name,
        'row_count', coalesce(v_count, 0),
        'total_bytes', coalesce(v_rec.total_bytes, 0),
        'table_bytes', coalesce(v_rec.table_bytes, 0),
        'index_bytes', coalesce(v_rec.index_bytes, 0),
        'total_pretty', pg_size_pretty(coalesce(v_rec.total_bytes, 0))
      )
    );
  end loop;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'bucket_id', b.id,
        'public', b.public,
        'file_count', coalesce(o.cnt, 0),
        'total_bytes', coalesce(o.bytes, 0),
        'total_pretty', pg_size_pretty(coalesce(o.bytes, 0))
      )
      order by b.id
    ),
    '[]'::jsonb
  )
  into v_buckets
  from storage.buckets b
  left join (
    select
      bucket_id,
      count(*)::bigint as cnt,
      coalesce(sum((metadata->>'size')::bigint), 0)::bigint as bytes
    from storage.objects
    group by bucket_id
  ) o on o.bucket_id = b.id;

  return jsonb_build_object(
    'tables', v_tables,
    'buckets', v_buckets
  );
end;
$$;

revoke all on function public.admin_get_db_storage_breakdown() from public;
grant execute on function public.admin_get_db_storage_breakdown() to authenticated;

notify pgrst, 'reload schema';

commit;
