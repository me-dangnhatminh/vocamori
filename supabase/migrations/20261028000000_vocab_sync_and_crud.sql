alter table public.vocabs
  add column if not exists translation text not null default '' check (char_length(translation) <= 500),
  add column if not exists phonetic text not null default '' check (char_length(phonetic) <= 120);

-- Preference snapshots may be stale on other devices. Only explicit Deck operations delete.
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
  end if;
  return new;
end;
$$;

create or replace function public.upsert_user_vocabs(p_rows jsonb) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := auth.uid(); v_count integer;
begin
  if v_user is null then raise exception 'Sign in required' using errcode = '28000'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) not between 1 and 500 then
    raise exception 'Invalid vocab rows' using errcode = '22023';
  end if;
  insert into public.vocabs (user_id, lexeme_id, target_language_code, word, context, url, translation, phonetic, saved_at, deck)
  select v_user, (item->>'lexeme_id')::bigint, item->>'target_language_code', item->>'word',
    coalesce(item->>'context', ''), coalesce(item->>'url', ''), coalesce(item->>'translation', ''),
    coalesce(item->>'phonetic', ''), (item->>'saved_at')::timestamptz, coalesce(nullif(btrim(item->>'deck'), ''), 'My words')
  from jsonb_array_elements(p_rows) item
  on conflict (user_id, lexeme_id, target_language_code) do update set
    word = case when excluded.saved_at >= vocabs.saved_at then excluded.word else vocabs.word end,
    context = case when excluded.context <> '' and (excluded.saved_at >= vocabs.saved_at or vocabs.context = '') then excluded.context else vocabs.context end,
    url = case when excluded.url <> '' and (excluded.saved_at >= vocabs.saved_at or vocabs.url = '') then excluded.url else vocabs.url end,
    translation = case when excluded.translation <> '' and (excluded.saved_at >= vocabs.saved_at or vocabs.translation = '') then excluded.translation else vocabs.translation end,
    phonetic = case when excluded.phonetic <> '' and (excluded.saved_at >= vocabs.saved_at or vocabs.phonetic = '') then excluded.phonetic else vocabs.phonetic end,
    deck = case when excluded.saved_at >= vocabs.saved_at then excluded.deck else vocabs.deck end,
    saved_at = greatest(vocabs.saved_at, excluded.saved_at);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.upsert_user_vocabs(jsonb) from public, anon;
grant execute on function public.upsert_user_vocabs(jsonb) to authenticated;

create index if not exists vocabs_user_cursor_idx on public.vocabs (user_id, saved_at desc, id asc);
create index if not exists sentences_user_cursor_idx on public.sentences (user_id, saved_at desc, id asc);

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
    'dueCount', (select count(*) from public.vocabs where user_id = v_user and review_stage <> 'new' and due_at <= now()),
    'newCount', (select count(*) from public.vocabs where user_id = v_user and review_stage = 'new'),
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
