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

-- Shared OntoLex-Lemon dictionary model. Locale tags use BCP 47; language codes use ISO 639.
create table if not exists public.languages (
  code text primary key check (code ~ '^[a-z]{2,3}$'),
  name text not null,
  native_name text not null
);
insert into public.languages (code, name, native_name) values
  ('de', 'German', 'Deutsch'), ('en', 'English', 'English'), ('es', 'Spanish', 'Español'),
  ('fr', 'French', 'Français'), ('it', 'Italian', 'Italiano'), ('ja', 'Japanese', '日本語'),
  ('ko', 'Korean', '한국어'), ('pt', 'Portuguese', 'Português'), ('ru', 'Russian', 'Русский'),
  ('vi', 'Vietnamese', 'Tiếng Việt'), ('zh', 'Chinese', '中文')
on conflict (code) do update set name = excluded.name, native_name = excluded.native_name;

create table if not exists public.lexical_sources (
  id bigint generated always as identity primary key,
  name text not null unique,
  homepage_url text,
  license text,
  attribution text,
  created_at timestamptz not null default now()
);
insert into public.lexical_sources (name, homepage_url, license, attribution)
values ('Free Dictionary API', 'https://dictionaryapi.dev/', null, 'Free Dictionary API')
on conflict (name) do nothing;

create table if not exists public.lexemes (
  id bigint generated always as identity primary key,
  language_code text not null references public.languages(code),
  lemma text not null check (char_length(btrim(lemma)) between 1 and 100),
  lemma_key text not null,
  part_of_speech text not null default 'unknown' check (char_length(part_of_speech) between 1 and 80),
  source_id bigint references public.lexical_sources(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint uq_lexeme_identity unique (language_code, lemma_key, part_of_speech)
);
create index if not exists lexemes_language_lemma_idx on public.lexemes (language_code, lemma_key);

create table if not exists public.forms (
  id bigint generated always as identity primary key,
  lexeme_id bigint not null references public.lexemes(id) on delete cascade,
  form text not null check (char_length(btrim(form)) between 1 and 100),
  form_key text not null,
  form_kind text not null default 'other' check (form_kind in ('canonical', 'other')),
  locale_tag text check (locale_tag is null or locale_tag ~ '^[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8})*$'),
  features jsonb not null default '{}'::jsonb check (jsonb_typeof(features) = 'object')
);
alter table public.forms add column if not exists form_kind text not null default 'other'
  check (form_kind in ('canonical', 'other'));
alter table public.forms drop constraint if exists forms_locale_tag_check;
alter table public.forms drop constraint if exists forms_locale_tag_bcp47_check;
alter table public.forms add constraint forms_locale_tag_bcp47_check
  check (locale_tag is null or locale_tag ~ '^[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8})*$');
create unique index if not exists forms_lexeme_form_locale_features_idx
  on public.forms (lexeme_id, form_key, coalesce(locale_tag, ''), features);
create unique index if not exists forms_single_canonical_per_lexeme_idx
  on public.forms (lexeme_id) where form_kind = 'canonical';
create index if not exists forms_lookup_idx on public.forms (form_key, locale_tag, lexeme_id);

create table if not exists public.pronunciations (
  id bigint generated always as identity primary key,
  lexeme_id bigint not null references public.lexemes(id) on delete cascade,
  locale_tag text not null check (locale_tag ~ '^[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8})*$'),
  ipa text,
  audio_url text,
  source_id bigint references public.lexical_sources(id) on delete set null,
  check (ipa is not null or audio_url is not null)
);
alter table public.pronunciations drop constraint if exists pronunciations_locale_tag_check;
alter table public.pronunciations drop constraint if exists pronunciations_locale_tag_bcp47_check;
alter table public.pronunciations add constraint pronunciations_locale_tag_bcp47_check
  check (locale_tag ~ '^[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8})*$');
create index if not exists pronunciations_lexeme_locale_idx on public.pronunciations (lexeme_id, locale_tag);

create table if not exists public.senses (
  id bigint generated always as identity primary key,
  lexeme_id bigint not null references public.lexemes(id) on delete cascade,
  sense_no integer not null check (sense_no >= 1),
  domain text,
  usage_locales text[] not null default array[]::text[],
  source_id bigint references public.lexical_sources(id) on delete set null,
  constraint uq_sense_order unique (lexeme_id, sense_no)
);

create table if not exists public.sense_glosses (
  id bigint generated always as identity primary key,
  sense_id bigint not null references public.senses(id) on delete cascade,
  language_code text not null references public.languages(code),
  gloss text not null,
  sort_order smallint not null default 1 check (sort_order >= 1),
  constraint uq_gloss unique (sense_id, language_code, sort_order)
);

create table if not exists public.sense_translations (
  id bigint generated always as identity primary key,
  source_sense_id bigint not null references public.senses(id) on delete cascade,
  target_language_code text not null references public.languages(code),
  translation text not null,
  translation_key text not null,
  target_sense_id bigint references public.senses(id) on delete set null,
  locale_tag text check (locale_tag is null or locale_tag ~ '^[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8})*$'),
  rank smallint not null default 1 check (rank >= 1),
  source_id bigint references public.lexical_sources(id) on delete set null,
  created_at timestamptz not null default now(),
  check (locale_tag is null or length(locale_tag) > 0)
);
alter table public.sense_translations drop constraint if exists sense_translations_locale_tag_check;
alter table public.sense_translations drop constraint if exists sense_translations_locale_tag_bcp47_check;
alter table public.sense_translations add constraint sense_translations_locale_tag_bcp47_check
  check (locale_tag is null or locale_tag ~ '^[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8})*$');
create index if not exists sense_translations_lookup_idx
  on public.sense_translations (source_sense_id, target_language_code, rank);

create table if not exists public.sense_examples (
  id bigint generated always as identity primary key,
  sense_id bigint not null references public.senses(id) on delete cascade,
  language_code text not null references public.languages(code),
  sentence text not null,
  source_id bigint references public.lexical_sources(id) on delete set null
);

create table if not exists public.example_translations (
  example_id bigint not null references public.sense_examples(id) on delete cascade,
  language_code text not null references public.languages(code),
  sentence text not null,
  primary key (example_id, language_code)
);

do $$ declare
  table_name text;
begin
  foreach table_name in array array['languages', 'lexical_sources', 'lexemes', 'forms',
    'pronunciations', 'senses', 'sense_glosses', 'sense_translations', 'sense_examples', 'example_translations'] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on public.%I from anon, authenticated', table_name);
    execute format('grant select on public.%I to authenticated', table_name);
    if not exists (select 1 from pg_policies where schemaname = 'public'
      and tablename = table_name and policyname = 'Authenticated read lexical data') then
      execute format('create policy %I on public.%I for select to authenticated using (true)',
        'Authenticated read lexical data', table_name);
    end if;
  end loop;
end $$;

create or replace function public.ensure_lexemes(p_entries jsonb)
returns table(language_code text, lemma_key text, part_of_speech text, lexeme_id bigint)
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  item jsonb;
  entry_language text;
  entry_lemma text;
  entry_key text;
  entry_form text;
  entry_form_key text;
  entry_pos text;
  entry_id bigint;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if p_entries is null or jsonb_typeof(p_entries) is distinct from 'array'
    or jsonb_array_length(p_entries) = 0 or jsonb_array_length(p_entries) > 500 then
    raise exception 'Invalid lexical entries' using errcode = '22023';
  end if;
  for item in select value from jsonb_array_elements(p_entries) loop
    entry_language := lower(btrim(item->>'languageCode'));
    entry_lemma := normalize(btrim(item->>'lemma'), NFC);
    entry_form := normalize(btrim(item->>'form'), NFC);
    entry_pos := lower(btrim(coalesce(item->>'partOfSpeech', 'unknown')));
    entry_key := lower(entry_lemma);
    entry_form_key := lower(entry_form);
    if entry_language is null or not exists (select 1 from public.languages where code = entry_language)
      or entry_lemma = '' or char_length(entry_lemma) > 100
      or entry_form = '' or char_length(entry_form) > 100
      or entry_pos = '' or char_length(entry_pos) > 80 then
      raise exception 'Invalid lexical entry' using errcode = '22023';
    end if;
    insert into public.lexemes (language_code, lemma, lemma_key, part_of_speech)
      values (entry_language, entry_lemma, entry_key, entry_pos)
      on conflict on constraint uq_lexeme_identity do update set lemma = public.lexemes.lemma
      returning id into entry_id;
    insert into public.forms (lexeme_id, form, form_key, form_kind)
      values (entry_id, entry_lemma, entry_key, 'canonical') on conflict do nothing;
    if entry_form_key <> entry_key then
      insert into public.forms (lexeme_id, form, form_key, form_kind)
        values (entry_id, entry_form, entry_form_key, 'other') on conflict do nothing;
    end if;
    language_code := entry_language;
    lemma_key := entry_key;
    part_of_speech := entry_pos;
    lexeme_id := entry_id;
    return next;
  end loop;
end;
$$;
revoke all on function public.ensure_lexemes(jsonb) from public, anon;
grant execute on function public.ensure_lexemes(jsonb) to authenticated;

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

alter table public.vocabs
  add column if not exists lexeme_id bigint,
  add column if not exists target_language_code text not null default 'vi';

insert into public.lexemes (language_code, lemma, lemma_key, part_of_speech)
select distinct
  case when exists (select 1 from public.languages where code = lower(p.settings->>'sourceLanguage'))
    then lower(p.settings->>'sourceLanguage') else 'en' end,
  normalize(btrim(v.word), NFC), lower(normalize(btrim(v.word), NFC)), 'unknown'
from public.vocabs v
left join public.user_preferences p on p.user_id = v.user_id
on conflict (language_code, lemma_key, part_of_speech) do nothing;

insert into public.forms (lexeme_id, form, form_key, form_kind)
select l.id, normalize(btrim(v.word), NFC), lower(normalize(btrim(v.word), NFC)), 'canonical'
from public.vocabs v
left join public.user_preferences p on p.user_id = v.user_id
join public.lexemes l on l.language_code =
  case when exists (select 1 from public.languages where code = lower(p.settings->>'sourceLanguage'))
    then lower(p.settings->>'sourceLanguage') else 'en' end
  and l.lemma_key = lower(normalize(btrim(v.word), NFC)) and l.part_of_speech = 'unknown'
on conflict do nothing;

update public.vocabs v set
  lexeme_id = l.id,
  target_language_code = coalesce(
    (select lower(p.settings->>'targetLanguage') from public.user_preferences p
      where p.user_id = v.user_id and exists (
        select 1 from public.languages where code = lower(p.settings->>'targetLanguage'))), 'vi')
from public.lexemes l
where l.language_code = coalesce(
    (select lower(p.settings->>'sourceLanguage') from public.user_preferences p
      where p.user_id = v.user_id and exists (
        select 1 from public.languages where code = lower(p.settings->>'sourceLanguage'))), 'en')
  and l.lemma_key = lower(normalize(btrim(v.word), NFC))
  and l.part_of_speech = 'unknown'
  and v.lexeme_id is null;

alter table public.vocabs alter column lexeme_id set not null;
do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.vocabs'::regclass
    and conname = 'vocabs_lexeme_id_fkey') then
    alter table public.vocabs add constraint vocabs_lexeme_id_fkey
      foreign key (lexeme_id) references public.lexemes(id) on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.vocabs'::regclass
    and conname = 'vocabs_target_language_code_fkey') then
    alter table public.vocabs add constraint vocabs_target_language_code_fkey
      foreign key (target_language_code) references public.languages(code);
  end if;
end $$;
alter table public.vocabs drop constraint if exists vocabs_user_id_normalized_word_key;
alter table public.vocabs drop constraint if exists vocabulary_user_id_normalized_word_key;
create unique index if not exists vocabs_user_lexeme_target_idx
  on public.vocabs (user_id, lexeme_id, target_language_code);
create index if not exists vocabs_user_normalized_word_idx on public.vocabs (user_id, normalized_word);

create or replace function public.ensure_vocab_lexeme() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  source_language text;
begin
  if new.lexeme_id is null then
    select lower(settings->>'sourceLanguage') into source_language
      from public.user_preferences where user_id = new.user_id;
    if not exists (select 1 from public.languages where code = source_language) then source_language := 'en'; end if;
    select ensured.lexeme_id into new.lexeme_id from public.ensure_lexemes(jsonb_build_array(jsonb_build_object(
      'languageCode', source_language, 'lemma', new.word, 'form', new.word,
      'partOfSpeech', 'unknown'))) ensured;
  end if;
  return new;
end;
$$;
drop trigger if exists vocab_lexeme on public.vocabs;
create trigger vocab_lexeme before insert or update of word, lexeme_id on public.vocabs
  for each row execute function public.ensure_vocab_lexeme();

alter table public.vocabs add column if not exists deck text not null default 'My words'
  check (char_length(deck) between 1 and 60);
create index if not exists vocabs_user_deck_idx on public.vocabs (user_id, deck, saved_at desc);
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

create table if not exists public.decks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  name_key text generated always as (lower(btrim(name))) stored,
  created_at timestamptz not null default now(),
  unique (user_id, name_key)
);
create index if not exists decks_user_name_idx on public.decks (user_id, name);
alter table public.decks enable row level security;
revoke all on public.decks from anon, authenticated;
grant select, insert, update, delete on public.decks to authenticated;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'decks'
    and policyname = 'Read own decks') then
    create policy "Read own decks" on public.decks for select to authenticated using ((select auth.uid()) = user_id);
    create policy "Add own decks" on public.decks for insert to authenticated with check ((select auth.uid()) = user_id);
    create policy "Update own decks" on public.decks for update to authenticated
      using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
    create policy "Delete own decks" on public.decks for delete to authenticated using ((select auth.uid()) = user_id);
  end if;
end $$;

insert into public.decks (user_id, name)
  select id, 'My words' from auth.users on conflict (user_id, name_key) do nothing;
insert into public.decks (user_id, name)
  select distinct on (user_id, lower(btrim(deck))) user_id, btrim(deck) from public.vocabs
  where char_length(btrim(deck)) between 1 and 60
  order by user_id, lower(btrim(deck)), saved_at
  on conflict (user_id, name_key) do nothing;
insert into public.decks (user_id, name)
  select distinct on (user_id, lower(btrim(value))) user_id, btrim(value)
  from public.user_preferences,
    lateral jsonb_array_elements_text(case when jsonb_typeof(settings->'vocabularyDecks') = 'array'
      then settings->'vocabularyDecks' else '[]'::jsonb end) value
  where char_length(btrim(value)) between 1 and 60
  order by user_id, lower(btrim(value))
  on conflict (user_id, name_key) do nothing;
update public.vocabs v set deck = b.name from public.decks b
  where v.user_id = b.user_id and lower(btrim(v.deck)) = b.name_key and v.deck <> b.name;

create or replace function public.ensure_default_deck() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.decks (user_id, name) values (new.id, 'My words')
    on conflict (user_id, name_key) do nothing;
  return new;
end;
$$;
drop trigger if exists auth_user_default_deck on auth.users;
create trigger auth_user_default_deck after insert on auth.users
  for each row execute function public.ensure_default_deck();

create or replace function public.ensure_vocab_deck() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  new.deck := btrim(new.deck);
  insert into public.decks (user_id, name) values (new.user_id, new.deck)
    on conflict (user_id, name_key) do update set name = public.decks.name
    returning name into new.deck;
  return new;
end;
$$;
drop trigger if exists vocab_deck on public.vocabs;
create trigger vocab_deck before insert or update of deck, user_id on public.vocabs
  for each row execute function public.ensure_vocab_deck();

create or replace function public.sync_preference_decks() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_name text;
begin
  if jsonb_typeof(new.settings->'vocabularyDecks') = 'array' then
    for v_name in select btrim(value) from jsonb_array_elements_text(new.settings->'vocabularyDecks') value loop
      if char_length(v_name) between 1 and 60 then
        insert into public.decks (user_id, name) values (new.user_id, v_name)
          on conflict (user_id, name_key) do nothing;
      end if;
    end loop;
    if tg_op = 'UPDATE' and jsonb_typeof(old.settings->'vocabularyDecks') = 'array' then
      delete from public.decks b where b.user_id = new.user_id and b.name_key <> 'my words'
        and exists (select 1 from jsonb_array_elements_text(old.settings->'vocabularyDecks') value
          where lower(btrim(value)) = b.name_key)
        and not exists (select 1 from jsonb_array_elements_text(new.settings->'vocabularyDecks') value
          where lower(btrim(value)) = b.name_key)
        and not exists (select 1 from public.vocabs v where v.user_id = new.user_id and lower(btrim(v.deck)) = b.name_key);
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists preference_decks on public.user_preferences;
create trigger preference_decks after insert or update of settings on public.user_preferences
  for each row execute function public.sync_preference_decks();

create or replace function public.create_deck(p_name text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_name text := btrim(normalize(p_name, NFC));
  v_settings jsonb;
begin
  if v_user is null then raise exception 'Sign in required' using errcode = '28000'; end if;
  if v_name is null or char_length(v_name) not between 1 and 60 then
    raise exception 'Invalid deck name' using errcode = '22023';
  end if;
  insert into public.user_preferences (user_id) values (v_user) on conflict (user_id) do nothing;
  select settings into v_settings from public.user_preferences where user_id = v_user for update;
  if exists (select 1 from public.decks where user_id = v_user and name_key = lower(v_name)) then
    raise exception 'Deck already exists' using errcode = '23505';
  end if;
  if (select count(*) from public.decks where user_id = v_user) >= 500 then
    raise exception 'Too many decks' using errcode = '54000';
  end if;
  insert into public.decks (user_id, name) values (v_user, v_name);
  update public.user_preferences set settings = jsonb_set(v_settings, '{vocabularyDecks}',
    coalesce(case when jsonb_typeof(v_settings->'vocabularyDecks') = 'array'
      then v_settings->'vocabularyDecks' end, '[]'::jsonb) || to_jsonb(v_name), true),
    updated_at = now() where user_id = v_user;
  return jsonb_build_object('name', v_name, 'wordCount', 0);
end;
$$;
revoke all on function public.create_deck(text) from public, anon;
grant execute on function public.create_deck(text) to authenticated;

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
    'deckCount', (select count(*) from public.decks where user_id = v_user),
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
