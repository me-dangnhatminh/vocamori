-- V1: account settings and saved vocabulary.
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
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create table if not exists public.vocabs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  word text not null check (char_length(word) between 1 and 100),
  normalized_word text generated always as (lower(btrim(word))) stored,
  context text not null default '' check (char_length(context) <= 2000),
  url text not null default '' check (char_length(url) <= 2048),
  saved_at timestamptz not null default now(),
  book text not null default 'My words' check (char_length(book) between 1 and 60),
  unique (user_id, normalized_word)
);
create index if not exists vocabs_user_saved_idx on public.vocabs (user_id, saved_at desc);
create index if not exists vocabs_user_book_idx on public.vocabs (user_id, book, saved_at desc);
alter table public.vocabs enable row level security;
revoke all on public.vocabs from anon, authenticated;
grant select, insert, update, delete on public.vocabs to authenticated;
create policy "Read own vocabs" on public.vocabs for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Add own vocabs" on public.vocabs for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Update own vocabs" on public.vocabs for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Delete own vocabs" on public.vocabs for delete to authenticated
  using ((select auth.uid()) = user_id);
