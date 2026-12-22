begin;

create table public.campus_theme_settings (
  id integer primary key check (id = 1),
  festival_override text not null default 'auto'
    check (festival_override in (
      'auto',
      'none',
      'christmas',
      'new_year',
      'pongal',
      'republic_day',
      'holi',
      'independence_day',
      'diwali'
    )),
  updated_at timestamptz not null default now()
);

insert into public.campus_theme_settings (id, festival_override)
values (1, 'auto')
on conflict (id) do nothing;

alter table public.campus_theme_settings enable row level security;

create policy "Anyone can read the campus festival theme"
  on public.campus_theme_settings for select to anon, authenticated
  using (true);

create policy "Admins can update the campus festival theme"
  on public.campus_theme_settings for update to authenticated
  using ((select public.is_superuser()))
  with check ((select public.is_superuser()));

grant select on public.campus_theme_settings to anon, authenticated;
grant update (festival_override, updated_at) on public.campus_theme_settings to authenticated;

alter table public.campus_theme_settings replica identity full;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'campus_theme_settings'
    ) then
    alter publication supabase_realtime add table public.campus_theme_settings;
  end if;
end $$;

commit;
