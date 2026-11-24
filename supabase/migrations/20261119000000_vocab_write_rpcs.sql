-- Authenticated clients can read their own rows, but mutations must pass through
-- owner-scoped functions which cannot modify scheduling fields directly.
-- Validate lexical associations even when the existing save RPC is invoked
-- directly, rather than through the server's ensure_lexemes preparation.
create or replace function public.upsert_user_vocabs(p_rows jsonb) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := auth.uid(); v_count integer;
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

create function public.edit_user_vocab(p_id uuid, p_updates jsonb)
returns setof public.vocabs language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := auth.uid(); v_existing public.vocabs%rowtype;
begin
  if v_user is null then raise exception 'Sign in required' using errcode = '28000'; end if;
  if jsonb_typeof(p_updates) is distinct from 'object' or p_updates = '{}'::jsonb
    or exists (select 1 from jsonb_object_keys(p_updates) k
      where k not in ('word', 'context', 'translation', 'phonetic', 'deck', 'lexeme_id', 'target_language_code'))
    or exists (select 1 from jsonb_each(p_updates) e
      where (e.key = 'lexeme_id' and jsonb_typeof(e.value) <> 'number')
         or (e.key <> 'lexeme_id' and jsonb_typeof(e.value) <> 'string'))
    or (p_updates ? 'word' and (char_length(btrim(p_updates->>'word')) not between 1 and 100))
    or (p_updates ? 'deck' and (char_length(btrim(p_updates->>'deck')) not between 1 and 60))
    or (p_updates ? 'context' and char_length(p_updates->>'context') > 2000)
    or (p_updates ? 'translation' and char_length(p_updates->>'translation') > 500)
    or (p_updates ? 'phonetic' and char_length(p_updates->>'phonetic') > 80)
    or (p_updates ? 'target_language_code' and not exists
      (select 1 from public.languages where code = p_updates->>'target_language_code')) then
    raise exception 'Invalid word update' using errcode = '22023';
  end if;
  select * into v_existing from public.vocabs where id = p_id and user_id = v_user for update;
  if not found then return; end if;
  -- Both the resulting lexeme and surface form must already be linked by
  -- ensure_lexemes. Lock the row while checking so concurrent edits cannot
  -- invalidate the pair between validation and update.
  if (p_updates ? 'word' or p_updates ? 'lexeme_id') and not exists (
    select 1 from public.forms f
    where f.lexeme_id = case when p_updates ? 'lexeme_id' then (p_updates->>'lexeme_id')::bigint else v_existing.lexeme_id end
      and f.form_key = lower(normalize(btrim(case when p_updates ? 'word' then p_updates->>'word' else v_existing.word end), NFC))
  ) then
    raise exception 'Word form does not belong to lexeme' using errcode = '22023';
  end if;
  return query update public.vocabs v set
    word = case when p_updates ? 'word' then p_updates->>'word' else v.word end,
    context = case when p_updates ? 'context' then p_updates->>'context' else v.context end,
    translation = case when p_updates ? 'translation' then p_updates->>'translation' else v.translation end,
    phonetic = case when p_updates ? 'phonetic' then p_updates->>'phonetic' else v.phonetic end,
    deck = case when p_updates ? 'deck' then p_updates->>'deck' else v.deck end,
    lexeme_id = case when p_updates ? 'lexeme_id' then (p_updates->>'lexeme_id')::bigint else v.lexeme_id end,
    target_language_code = case when p_updates ? 'target_language_code' then p_updates->>'target_language_code' else v.target_language_code end,
    saved_at = now()
    where v.id = p_id and v.user_id = v_user returning v.*;
end;
$$;

create function public.move_user_vocabs(p_ids uuid[], p_deck text)
returns table(id uuid) language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'Sign in required' using errcode = '28000'; end if;
  if coalesce(cardinality(p_ids), 0) not between 1 and 500 or p_deck is null
    or char_length(btrim(p_deck)) not between 1 and 60 then
    raise exception 'Invalid word IDs or deck' using errcode = '22023';
  end if;
  return query update public.vocabs v set deck = btrim(normalize(p_deck, NFC)), saved_at = now()
    where v.user_id = v_user and v.id = any(p_ids) returning v.id;
end;
$$;

create function public.delete_user_vocabs(p_ids uuid[] default null, p_word text default null,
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
  return query delete from public.vocabs v where v.user_id = v_user
    and (case when p_ids is not null then v.id = any(p_ids)
      else v.normalized_word = lower(normalize(btrim(p_word), NFC)) end)
    and (p_target_language is null or v.target_language_code = p_target_language)
    returning v.id;
end;
$$;

create function public.delete_user_vocab(p_id uuid, p_revision uuid default null)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := auth.uid(); v_revision uuid;
begin
  if v_user is null then raise exception 'Sign in required' using errcode = '28000'; end if;
  select mutation_revision into v_revision from public.vocabs
    where id = p_id and user_id = v_user for update;
  if not found then return 'missing'; end if;
  if p_revision is not null and p_revision <> v_revision then return 'changed'; end if;
  delete from public.vocabs where id = p_id and user_id = v_user;
  return 'deleted';
end;
$$;

revoke all on function public.edit_user_vocab(uuid, jsonb) from public, anon;
revoke all on function public.move_user_vocabs(uuid[], text) from public, anon;
revoke all on function public.delete_user_vocabs(uuid[], text, text) from public, anon;
revoke all on function public.delete_user_vocab(uuid, uuid) from public, anon;
grant execute on function public.edit_user_vocab(uuid, jsonb) to authenticated;
grant execute on function public.move_user_vocabs(uuid[], text) to authenticated;
grant execute on function public.delete_user_vocabs(uuid[], text, text) to authenticated;
grant execute on function public.delete_user_vocab(uuid, uuid) to authenticated;

drop policy if exists "Add own decks" on public.decks;
drop policy if exists "Update own decks" on public.decks;
drop policy if exists "Delete own decks" on public.decks;
drop policy if exists "Add own vocabs" on public.vocabs;
drop policy if exists "Update own vocabs" on public.vocabs;
drop policy if exists "Delete own vocabs" on public.vocabs;
revoke insert, update, delete on public.decks, public.vocabs from authenticated;
