-- Migration: Expand assignment-files bucket allowed MIME types, file size limit, and ensure storage RLS allows student uploads & staff reads
begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'assignment-files',
  'assignment-files',
  false,
  20971520,
  array[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/zip',
    'application/x-zip-compressed',
    'application/octet-stream',
    'text/plain',
    'text/csv',
    'image/jpeg',
    'image/png',
    'image/webp'
  ]
)
on conflict (id) do update
  set public = false,
      file_size_limit = 20971520,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Allow upload to assignment-files" on storage.objects;
drop policy if exists "Allow read on assignment-files" on storage.objects;
drop policy if exists "Allow update on assignment-files" on storage.objects;
drop policy if exists "Allow delete on assignment-files" on storage.objects;

create policy "Allow upload to assignment-files"
  on storage.objects
  for insert
  to authenticated
  with check (bucket_id = 'assignment-files');

create policy "Allow read on assignment-files"
  on storage.objects
  for select
  to authenticated
  using (bucket_id = 'assignment-files');

create policy "Allow update on assignment-files"
  on storage.objects
  for update
  to authenticated
  using (bucket_id = 'assignment-files')
  with check (bucket_id = 'assignment-files');

create policy "Allow delete on assignment-files"
  on storage.objects
  for delete
  to authenticated
  using (bucket_id = 'assignment-files');

commit;
