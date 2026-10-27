-- Deck changes run in one transaction so vocab and preferences cannot diverge.
create or replace function public.rename_deck(p_old_name text, p_new_name text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_old text := btrim(normalize(p_old_name, NFC));
  v_new text := btrim(normalize(p_new_name, NFC));
  v_decks jsonb;
begin
  if v_user is null then raise exception 'Sign in required' using errcode = '28000'; end if;
  if v_old is null or v_new is null or char_length(v_old) not between 1 and 60
      or char_length(v_new) not between 1 and 60 or lower(v_old) = 'my words' then
    raise exception 'Invalid deck name' using errcode = '22023';
  end if;
  insert into public.user_preferences (user_id) values (v_user) on conflict (user_id) do nothing;
  perform 1 from public.user_preferences where user_id = v_user for update;
  if not exists (select 1 from public.decks where user_id = v_user and name_key = lower(v_old)) then
    raise exception 'Deck not found' using errcode = 'P0002';
  end if;
  if lower(v_old) <> lower(v_new) and exists
      (select 1 from public.decks where user_id = v_user and name_key = lower(v_new)) then
    raise exception 'Deck already exists' using errcode = '23505';
  end if;
  update public.decks set name = v_new where user_id = v_user and name_key = lower(v_old);
  update public.vocabs set deck = v_new where user_id = v_user and lower(btrim(deck)) = lower(v_old);
  select coalesce(jsonb_agg(name order by created_at), '[]'::jsonb) into v_decks
    from public.decks where user_id = v_user;
  update public.user_preferences set settings = jsonb_set(
    case when settings->>'activeDeck' = v_old then jsonb_set(settings, '{activeDeck}', to_jsonb(v_new), true)
      else settings end, '{vocabularyDecks}', v_decks, true), updated_at = now()
    where user_id = v_user;
  return jsonb_build_object('name', v_new);
end;
$$;
revoke all on function public.rename_deck(text, text) from public, anon;
grant execute on function public.rename_deck(text, text) to authenticated;

create or replace function public.delete_deck(p_name text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_name text := btrim(normalize(p_name, NFC));
  v_decks jsonb;
  v_moved integer;
begin
  if v_user is null then raise exception 'Sign in required' using errcode = '28000'; end if;
  if v_name is null or char_length(v_name) not between 1 and 60 or lower(v_name) = 'my words' then
    raise exception 'Invalid deck name' using errcode = '22023';
  end if;
  insert into public.user_preferences (user_id) values (v_user) on conflict (user_id) do nothing;
  perform 1 from public.user_preferences where user_id = v_user for update;
  if not exists (select 1 from public.decks where user_id = v_user and name_key = lower(v_name)) then
    raise exception 'Deck not found' using errcode = 'P0002';
  end if;
  update public.vocabs set deck = 'My words' where user_id = v_user and lower(btrim(deck)) = lower(v_name);
  get diagnostics v_moved = row_count;
  delete from public.decks where user_id = v_user and name_key = lower(v_name);
  select coalesce(jsonb_agg(name order by created_at), '[]'::jsonb) into v_decks
    from public.decks where user_id = v_user;
  update public.user_preferences set settings = jsonb_set(
    case when settings->>'activeDeck' = v_name then jsonb_set(settings, '{activeDeck}', '"My words"'::jsonb, true)
      else settings end, '{vocabularyDecks}', v_decks, true), updated_at = now()
    where user_id = v_user;
  return jsonb_build_object('movedWords', v_moved);
end;
$$;
revoke all on function public.delete_deck(text) from public, anon;
grant execute on function public.delete_deck(text) to authenticated;
