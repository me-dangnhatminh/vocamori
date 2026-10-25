-- V2 upgrades the original table names in place when this database predates V1.
do $$ begin
  if to_regclass('public.vocabs') is null and to_regclass('public.vocabulary') is not null then
    alter table public.vocabulary rename to vocabs;
  end if;
  if to_regclass('public.sentences') is null and to_regclass('public.saved_sentences') is not null then
    alter table public.saved_sentences rename to sentences;
  end if;
  if to_regclass('public.reviews') is null and to_regclass('public.review_events') is not null then
    alter table public.review_events rename to reviews;
  end if;
end $$;

create table if not exists public.user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.user_preferences enable row level security;
revoke all on public.user_preferences from anon, authenticated;
grant select, insert, update on public.user_preferences to authenticated;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'user_preferences'
    and policyname = 'Read own preferences') then
    create policy "Read own preferences" on public.user_preferences for select to authenticated
      using ((select auth.uid()) = user_id);
    create policy "Add own preferences" on public.user_preferences for insert to authenticated
      with check ((select auth.uid()) = user_id);
    create policy "Update own preferences" on public.user_preferences for update to authenticated
      using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
  end if;
end $$;

alter table public.vocabs add column if not exists book text not null default 'My words'
  check (char_length(book) between 1 and 60);
create index if not exists vocabs_user_book_idx on public.vocabs (user_id, book, saved_at desc);
alter table public.vocabs
  add column if not exists review_stage text not null default 'new'
    check (review_stage in ('new', 'learning', 'review', 'mastered')),
  add column if not exists interval_days integer not null default 0 check (interval_days >= 0),
  add column if not exists ease_factor numeric(4,2) not null default 2.50 check (ease_factor between 1.30 and 9.99),
  add column if not exists reps integer not null default 0 check (reps >= 0),
  add column if not exists lapses integer not null default 0 check (lapses >= 0),
  add column if not exists due_at timestamptz not null default now(),
  add column if not exists last_reviewed_at timestamptz;

create index if not exists vocabs_user_due_idx on public.vocabs (user_id, due_at);

create table if not exists public.books (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  name_key text generated always as (lower(btrim(name))) stored,
  created_at timestamptz not null default now(),
  unique (user_id, name_key)
);
create index if not exists books_user_name_idx on public.books (user_id, name);
alter table public.books enable row level security;
revoke all on public.books from anon, authenticated;
grant select, insert, update, delete on public.books to authenticated;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'books'
    and policyname = 'Read own books') then
    create policy "Read own books" on public.books for select to authenticated using ((select auth.uid()) = user_id);
    create policy "Add own books" on public.books for insert to authenticated with check ((select auth.uid()) = user_id);
    create policy "Update own books" on public.books for update to authenticated
      using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
    create policy "Delete own books" on public.books for delete to authenticated using ((select auth.uid()) = user_id);
  end if;
end $$;

insert into public.books (user_id, name)
  select id, 'My words' from auth.users on conflict (user_id, name_key) do nothing;
insert into public.books (user_id, name)
  select distinct on (user_id, lower(btrim(book))) user_id, btrim(book) from public.vocabs
  where char_length(btrim(book)) between 1 and 60
  order by user_id, lower(btrim(book)), saved_at
  on conflict (user_id, name_key) do nothing;
insert into public.books (user_id, name)
  select distinct on (user_id, lower(btrim(value))) user_id, btrim(value)
  from public.user_preferences,
    lateral jsonb_array_elements_text(case when jsonb_typeof(settings->'vocabularyBooks') = 'array'
      then settings->'vocabularyBooks' else '[]'::jsonb end) value
  where char_length(btrim(value)) between 1 and 60
  order by user_id, lower(btrim(value))
  on conflict (user_id, name_key) do nothing;
update public.vocabs v set book = b.name from public.books b
  where v.user_id = b.user_id and lower(btrim(v.book)) = b.name_key and v.book <> b.name;

create or replace function public.ensure_default_book() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.books (user_id, name) values (new.id, 'My words')
    on conflict (user_id, name_key) do nothing;
  return new;
end;
$$;
drop trigger if exists auth_user_default_book on auth.users;
create trigger auth_user_default_book after insert on auth.users
  for each row execute function public.ensure_default_book();

create or replace function public.ensure_vocab_book() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  new.book := btrim(new.book);
  insert into public.books (user_id, name) values (new.user_id, new.book)
    on conflict (user_id, name_key) do update set name = public.books.name
    returning name into new.book;
  return new;
end;
$$;
drop trigger if exists vocab_book on public.vocabs;
create trigger vocab_book before insert or update of book, user_id on public.vocabs
  for each row execute function public.ensure_vocab_book();

create or replace function public.sync_preference_books() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_name text;
begin
  if jsonb_typeof(new.settings->'vocabularyBooks') = 'array' then
    for v_name in select btrim(value) from jsonb_array_elements_text(new.settings->'vocabularyBooks') value loop
      if char_length(v_name) between 1 and 60 then
        insert into public.books (user_id, name) values (new.user_id, v_name)
          on conflict (user_id, name_key) do nothing;
      end if;
    end loop;
    if tg_op = 'UPDATE' and jsonb_typeof(old.settings->'vocabularyBooks') = 'array' then
      delete from public.books b where b.user_id = new.user_id and b.name_key <> 'my words'
        and exists (select 1 from jsonb_array_elements_text(old.settings->'vocabularyBooks') value
          where lower(btrim(value)) = b.name_key)
        and not exists (select 1 from jsonb_array_elements_text(new.settings->'vocabularyBooks') value
          where lower(btrim(value)) = b.name_key)
        and not exists (select 1 from public.vocabs v where v.user_id = new.user_id and lower(btrim(v.book)) = b.name_key);
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists preference_books on public.user_preferences;
create trigger preference_books after insert or update of settings on public.user_preferences
  for each row execute function public.sync_preference_books();

create or replace function public.create_book(p_name text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_name text := btrim(normalize(p_name, NFC));
  v_settings jsonb;
begin
  if v_user is null then raise exception 'Sign in required' using errcode = '28000'; end if;
  if v_name is null or char_length(v_name) not between 1 and 60 then
    raise exception 'Invalid book name' using errcode = '22023';
  end if;
  insert into public.user_preferences (user_id) values (v_user) on conflict (user_id) do nothing;
  select settings into v_settings from public.user_preferences where user_id = v_user for update;
  if exists (select 1 from public.books where user_id = v_user and name_key = lower(v_name)) then
    raise exception 'Book already exists' using errcode = '23505';
  end if;
  if (select count(*) from public.books where user_id = v_user) >= 500 then
    raise exception 'Too many books' using errcode = '54000';
  end if;
  insert into public.books (user_id, name) values (v_user, v_name);
  update public.user_preferences set settings = jsonb_set(v_settings, '{vocabularyBooks}',
    coalesce(case when jsonb_typeof(v_settings->'vocabularyBooks') = 'array'
      then v_settings->'vocabularyBooks' end, '[]'::jsonb) || to_jsonb(v_name), true),
    updated_at = now() where user_id = v_user;
  return jsonb_build_object('name', v_name, 'wordCount', 0);
end;
$$;
revoke all on function public.create_book(text) from public, anon;
grant execute on function public.create_book(text) to authenticated;

create table if not exists public.sentences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_text text not null check (char_length(source_text) between 1 and 2000),
  translated_text text not null default '' check (char_length(translated_text) <= 2000),
  source_language text not null default 'en' check (char_length(source_language) between 2 and 12),
  target_language text not null default 'vi' check (char_length(target_language) between 2 and 12),
  source_url text not null default '' check (char_length(source_url) <= 2048),
  timestamp_ms bigint check (timestamp_ms between 0 and 864000000),
  saved_at timestamptz not null default now(),
  client_mutation_id uuid,
  unique (user_id, client_mutation_id)
);
create index if not exists sentences_user_saved_idx on public.sentences (user_id, saved_at desc);
alter table public.sentences enable row level security;
revoke all on public.sentences from anon, authenticated;
grant select, insert, delete on public.sentences to authenticated;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'sentences'
    and policyname = 'Read own sentences') then
    create policy "Read own sentences" on public.sentences for select to authenticated using ((select auth.uid()) = user_id);
    create policy "Add own sentences" on public.sentences for insert to authenticated with check ((select auth.uid()) = user_id);
    create policy "Delete own sentences" on public.sentences for delete to authenticated using ((select auth.uid()) = user_id);
  end if;
end $$;

create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  vocab_id uuid not null references public.vocabs(id) on delete cascade,
  client_mutation_id uuid not null,
  grade text not null check (grade in ('again', 'hard', 'good', 'easy')),
  reviewed_at timestamptz not null default now(),
  unique (user_id, client_mutation_id)
);
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public'
    and table_name = 'reviews' and column_name = 'word_id') then
    alter table public.reviews rename column word_id to vocab_id;
  end if;
end $$;
create index if not exists reviews_user_time_idx on public.reviews (user_id, reviewed_at desc);
alter table public.reviews enable row level security;
revoke all on public.reviews from anon, authenticated;
grant select on public.reviews to authenticated;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'reviews'
    and policyname = 'Read own review events') then
    create policy "Read own review events" on public.reviews for select to authenticated
      using ((select auth.uid()) = user_id);
  end if;
end $$;

create or replace function public.review_vocab(p_vocab_id uuid, p_grade text, p_mutation_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_word public.vocabs%rowtype;
  v_existing public.reviews%rowtype;
  v_interval integer;
  v_ease numeric(4,2);
  v_reps integer;
  v_lapses integer;
  v_stage text;
  v_due timestamptz;
  v_now timestamptz := now();
begin
  if v_user is null then raise exception 'Sign in required' using errcode = '28000'; end if;
  if p_grade not in ('again', 'hard', 'good', 'easy') or p_mutation_id is null then
    raise exception 'Invalid review' using errcode = '22023';
  end if;
  select * into v_word from public.vocabs
    where id = p_vocab_id and user_id = v_user for update;
  if not found then raise exception 'Word not found' using errcode = 'P0002'; end if;
  select * into v_existing from public.reviews
    where user_id = v_user and client_mutation_id = p_mutation_id;
  if found then
    if v_existing.vocab_id <> p_vocab_id or v_existing.grade <> p_grade then
      raise exception 'Mutation ID already used' using errcode = '23505';
    end if;
    return jsonb_build_object('wordId', p_vocab_id, 'dueAt', v_word.due_at,
      'stage', v_word.review_stage, 'intervalDays', v_word.interval_days,
      'easeFactor', v_word.ease_factor, 'reps', v_word.reps, 'lapses', v_word.lapses,
      'lastReviewedAt', v_word.last_reviewed_at, 'replayed', true);
  end if;

  v_ease := v_word.ease_factor;
  v_reps := v_word.reps;
  v_lapses := v_word.lapses;
  if p_grade = 'again' then
    v_interval := 0;
    v_ease := greatest(1.30, v_ease - 0.20);
    v_reps := 0;
    v_lapses := v_lapses + 1;
    v_stage := 'learning';
    v_due := v_now + interval '10 minutes';
  elsif p_grade = 'hard' then
    v_interval := case when v_reps = 0 then 1 else greatest(1, round(v_word.interval_days * 1.2)::integer) end;
    v_ease := greatest(1.30, v_ease - 0.15);
    v_reps := v_reps + 1;
    v_stage := case when v_interval >= 14 then 'mastered' else 'review' end;
    v_due := v_now + v_interval * interval '1 day';
  elsif p_grade = 'good' then
    v_interval := case when v_reps = 0 then 1 when v_reps = 1 then 3
      else greatest(2, round(v_word.interval_days * v_ease)::integer) end;
    v_reps := v_reps + 1;
    v_stage := case when v_interval >= 14 then 'mastered' else 'review' end;
    v_due := v_now + v_interval * interval '1 day';
  else
    v_interval := case when v_reps = 0 then 4
      else greatest(4, round(greatest(v_word.interval_days, 2) * v_ease * 1.3)::integer) end;
    v_ease := least(9.99, v_ease + 0.15);
    v_reps := v_reps + 1;
    v_stage := case when v_interval >= 10 then 'mastered' else 'review' end;
    v_due := v_now + v_interval * interval '1 day';
  end if;

  update public.vocabs set review_stage = v_stage, interval_days = v_interval,
    ease_factor = v_ease, reps = v_reps, lapses = v_lapses, due_at = v_due,
    last_reviewed_at = v_now where id = p_vocab_id and user_id = v_user;
  insert into public.reviews (user_id, vocab_id, client_mutation_id, grade, reviewed_at)
    values (v_user, p_vocab_id, p_mutation_id, p_grade, v_now);
  return jsonb_build_object('wordId', p_vocab_id, 'dueAt', v_due, 'stage', v_stage,
    'intervalDays', v_interval, 'easeFactor', v_ease, 'reps', v_reps,
    'lapses', v_lapses, 'lastReviewedAt', v_now, 'replayed', false);
end;
$$;
revoke all on function public.review_vocab(uuid, text, uuid) from public, anon;
grant execute on function public.review_vocab(uuid, text, uuid) to authenticated;

create or replace function public.learning_overview()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'Sign in required' using errcode = '28000'; end if;
  return jsonb_build_object(
    'wordCount', (select count(*) from public.vocabs where user_id = v_user),
    'sentenceCount', (select count(*) from public.sentences where user_id = v_user),
    'bookCount', (select count(*) from public.books where user_id = v_user),
    'dueCount', (select count(*) from public.vocabs where user_id = v_user and due_at <= now()),
    'masteredCount', (select count(*) from public.vocabs where user_id = v_user and review_stage = 'mastered'),
    'reviewsLast7Days', (select count(*) from public.reviews
      where user_id = v_user and reviewed_at >= now() - interval '7 days'),
    'activity', coalesce((
      select jsonb_agg(jsonb_build_object('kind', recent.kind, 'label', recent.label,
        'occurredAt', recent.occurred_at) order by recent.occurred_at desc)
      from (
        select 'word'::text as kind, word as label, saved_at as occurred_at
          from public.vocabs where user_id = v_user
        union all
        select 'sentence', left(source_text, 120), saved_at
          from public.sentences where user_id = v_user
        union all
        select 'review', word || ' · ' || grade, reviewed_at
          from public.reviews join public.vocabs on vocabs.id = reviews.vocab_id
          where reviews.user_id = v_user
        order by occurred_at desc limit 12
      ) recent
    ), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.learning_overview() from public, anon;
grant execute on function public.learning_overview() to authenticated;
