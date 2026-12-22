begin;

update public.campus_theme_settings
set festival_override = 'none',
    updated_at = now()
where festival_override = 'auto';

alter table public.campus_theme_settings
  alter column festival_override set default 'none';

alter table public.campus_theme_settings
  drop constraint if exists campus_theme_settings_festival_override_check;

alter table public.campus_theme_settings
  add constraint campus_theme_settings_festival_override_check
  check (festival_override in (
    'none',
    'christmas',
    'new_year',
    'pongal',
    'republic_day',
    'holi',
    'independence_day',
    'diwali'
  ));

commit;
