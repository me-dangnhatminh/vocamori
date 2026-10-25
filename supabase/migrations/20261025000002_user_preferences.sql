create table if not exists public.user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.user_preferences enable row level security;
revoke all on public.user_preferences from anon, authenticated;
grant select, insert, update on public.user_preferences to authenticated;

create policy "Read own preferences" on public.user_preferences for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Add own preferences" on public.user_preferences for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Update own preferences" on public.user_preferences for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
