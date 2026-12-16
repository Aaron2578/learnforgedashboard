-- Migration: Switch trainer login email domain from @learnforge.com to @learnforge.edu.in
begin;

update auth.users u
set
  email = regexp_replace(u.email, '@learnforge\.com$', '@learnforge.edu.in', 'i'),
  updated_at = now()
where u.id in (
  select p.id from public.profiles p
  where p.role = 'trainer'
)
  and u.email ~* '@learnforge\.com$';

update auth.identities i
set
  identity_data = jsonb_set(
    i.identity_data,
    '{email}',
    to_jsonb(regexp_replace(i.identity_data->>'email', '@learnforge\.com$', '@learnforge.edu.in', 'i')),
    true
  ),
  updated_at = now()
where i.user_id in (
  select p.id from public.profiles p
  where p.role = 'trainer'
)
  and coalesce(i.identity_data->>'email', '') ~* '@learnforge\.com$';

update public.profiles
set email = regexp_replace(email, '@learnforge\.com$', '@learnforge.edu.in', 'i')
where role = 'trainer'
  and email ~* '@learnforge\.com$';

update public.trainer_credentials
set
  email = regexp_replace(email, '@learnforge\.com$', '@learnforge.edu.in', 'i'),
  updated_at = now()
where email ~* '@learnforge\.com$';

notify pgrst, 'reload schema';

commit;
