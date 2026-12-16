-- Migration: Remove credential_audit_logs table for streamlined Admin Student Credentials workflow
begin;

drop table if exists public.credential_audit_logs cascade;

notify pgrst, 'reload schema';

commit;
