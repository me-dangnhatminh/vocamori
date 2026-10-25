create table if not exists public.vocabulary (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  word text not null check (char_length(word) between 1 and 100),
  normalized_word text generated always as (lower(btrim(word))) stored,
  context text not null default '' check (char_length(context) <= 2000),
  url text not null default '' check (char_length(url) <= 2048),
  saved_at timestamptz not null default now(),
  unique (user_id, normalized_word)
);

create index if not exists vocabulary_user_saved_at_idx on public.vocabulary (user_id, saved_at desc);
alter table public.vocabulary enable row level security;
revoke all on public.vocabulary from anon, authenticated;
grant select, insert, update, delete on public.vocabulary to authenticated;

create policy "Read own vocabulary" on public.vocabulary for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Add own vocabulary" on public.vocabulary for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Update own vocabulary" on public.vocabulary for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "Delete own vocabulary" on public.vocabulary for delete to authenticated
  using ((select auth.uid()) = user_id);
