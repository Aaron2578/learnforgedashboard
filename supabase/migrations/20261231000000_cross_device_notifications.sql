-- Cross-device read tracking for admin and trainer portal notifications
create table if not exists public.portal_notification_reads (
  user_id uuid not null references auth.users(id) on delete cascade,
  notification_key text not null,
  read_at timestamptz not null default now(),
  primary key (user_id, notification_key)
);

alter table public.portal_notification_reads enable row level security;

drop policy if exists "Users can read their own portal notification state" on public.portal_notification_reads;
create policy "Users can read their own portal notification state"
  on public.portal_notification_reads
  for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "Users can mark their own portal notifications read" on public.portal_notification_reads;
create policy "Users can mark their own portal notifications read"
  on public.portal_notification_reads
  for insert
  to authenticated
  with check (user_id = auth.uid());

drop policy if exists "Users can update their own portal notification state" on public.portal_notification_reads;
create policy "Users can update their own portal notification state"
  on public.portal_notification_reads
  for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
