-- Offline clients may replay an old capture after a deletion. Store only
-- identity and a fresh confirmation ID, never the text or the review history.
create table public.vocab_deletions (
  user_id uuid not null references auth.users(id) on delete cascade,
  lexeme_id bigint not null references public.lexemes(id) on delete cascade,
  target_language_code text not null references public.languages(code),
  deletion_id uuid not null default gen_random_uuid(),
  primary key (user_id, lexeme_id, target_language_code)
);
alter table public.vocab_deletions enable row level security;
revoke all on public.vocab_deletions from public, anon, authenticated;

-- Both paths lock before inspecting the current row or the absent identity.
-- An ordinary row lock alone cannot protect an identity after deletion.
create or replace function public.upsert_user_vocabs(p_rows jsonb) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := auth.uid(); v_count integer; v_conflict uuid;
begin
  if v_user is null then raise exception 'Sign in required' using errcode = '28000'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) not between 1 and 500 then
    raise exception 'Invalid vocab rows' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_rows) item
    where not exists (select 1 from public.forms f
      where f.lexeme_id = (item->>'lexeme_id')::bigint
        and f.form_key = lower(normalize(btrim(item->>'word'), NFC)))
  ) then
    raise exception 'Word form does not belong to lexeme' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('lingora:vocabs:' || v_user::text, 0));

  select d.deletion_id into v_conflict
    from jsonb_array_elements(p_rows) item
    join public.vocab_deletions d on d.user_id = v_user
      and d.lexeme_id = (item->>'lexeme_id')::bigint
      and d.target_language_code = item->>'target_language_code'
    where d.deletion_id::text is distinct from item->>'deletion_id'
    limit 1;
  if found then
    raise exception 'Deleted vocabulary' using errcode = 'PT409', detail = v_conflict::text;
  end if;

  delete from public.vocab_deletions d using jsonb_array_elements(p_rows) item
    where d.user_id = v_user and d.lexeme_id = (item->>'lexeme_id')::bigint
      and d.target_language_code = item->>'target_language_code'
      and d.deletion_id::text = item->>'deletion_id';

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

create or replace function public.delete_user_vocabs(p_ids uuid[] default null, p_word text default null,
  p_target_language text default null)
returns table(id uuid) language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'Sign in required' using errcode = '28000'; end if;
  if (p_ids is null) = (p_word is null)
    or (p_ids is not null and cardinality(p_ids) not between 1 and 500)
    or (p_word is not null and char_length(btrim(p_word)) not between 1 and 100)
    or (p_target_language is not null and not exists
      (select 1 from public.languages where code = p_target_language)) then
    raise exception 'Invalid word selection' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('lingora:vocabs:' || v_user::text, 0));
  return query
  with removed as (
    delete from public.vocabs v where v.user_id = v_user
    and (case when p_ids is not null then v.id = any(p_ids)
      else v.normalized_word = lower(normalize(btrim(p_word), NFC)) end)
    and (p_target_language is null or v.target_language_code = p_target_language)
    returning v.id, v.lexeme_id, v.target_language_code
  ), recorded as (
    insert into public.vocab_deletions (user_id, lexeme_id, target_language_code)
      select v_user, r.lexeme_id, r.target_language_code from removed r
      on conflict (user_id, lexeme_id, target_language_code)
      do update set deletion_id = excluded.deletion_id
  )
  select r.id from removed r;
end;
$$;

create or replace function public.delete_user_vocab(p_id uuid, p_revision uuid default null)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := auth.uid(); v_revision uuid;
begin
  if v_user is null then raise exception 'Sign in required' using errcode = '28000'; end if;
  perform pg_advisory_xact_lock(hashtextextended('lingora:vocabs:' || v_user::text, 0));
  select mutation_revision into v_revision from public.vocabs
    where id = p_id and user_id = v_user for update;
  if not found then return 'missing'; end if;
  if p_revision is not null and p_revision <> v_revision then return 'changed'; end if;
  perform public.delete_user_vocabs(array[p_id]);
  return 'deleted';
end;
$$;
