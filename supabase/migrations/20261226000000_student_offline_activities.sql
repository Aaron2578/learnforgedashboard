begin;

alter table public.campus_theme_settings
  add column if not exists student_activity_enabled boolean not null default false;

grant update (student_activity_enabled, updated_at)
  on public.campus_theme_settings to authenticated;

commit;
