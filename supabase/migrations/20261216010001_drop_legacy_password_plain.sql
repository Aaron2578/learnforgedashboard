-- Migration: Remove legacy password_plain column now that passwords are stored as AES-256-GCM encrypted_password
begin;

alter table public.student_credentials
  drop column if exists password_plain;

notify pgrst, 'reload schema';

commit;
