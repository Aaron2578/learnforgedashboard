begin;

alter table public.campus_theme_settings
  alter column festival_override set default 'none';

update public.campus_theme_settings
set festival_override = 'none',
    updated_at = now()
where id = 1
  and festival_override = 'auto';

commit;
