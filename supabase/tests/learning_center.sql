-- Run after migrations against a disposable/local database with psql -v ON_ERROR_STOP=1.
-- The transaction keeps the fixture out of the database.
begin;
do $test$
declare
  owner_id uuid := gen_random_uuid();
  outsider_id uuid := gen_random_uuid();
  word_id uuid;
  mutation_id uuid := gen_random_uuid();
  first_review jsonb;
  repeated_review jsonb;
  overview jsonb;
  shared_lexeme_id bigint;
  original_revision uuid;
  updated_revision uuid;
begin
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, created_at, updated_at)
    values
      (owner_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
        'vocamori-owner-probe@example.invalid', '', now(), now()),
      (outsider_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
        'vocamori-outsider-probe@example.invalid', '', now(), now());
  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  insert into public.vocabs (user_id, word, context, url)
    values (owner_id, 'probe', 'A probe sentence.', '') returning id, mutation_revision into word_id, original_revision;
  if original_revision is null then raise exception 'New vocab has no revision'; end if;
  update public.vocabs set context = 'A later save.', mutation_revision = original_revision where id = word_id
    returning mutation_revision into updated_revision;
  if updated_revision is null or updated_revision = original_revision then
    raise exception 'Updating a vocab must replace its revision';
  end if;
  delete from public.vocabs where id = word_id and user_id = owner_id and mutation_revision = original_revision;
  if not exists (select 1 from public.vocabs where id = word_id) then
    raise exception 'Conditional delete removed a newer vocab';
  end if;
  if not exists (
    select 1 from public.vocabs v join public.lexemes l on l.id = v.lexeme_id
      join public.forms f on f.lexeme_id = l.id and f.form_kind = 'canonical'
    where v.id = word_id and l.language_code = 'en' and l.lemma = 'probe' and f.form = 'probe'
  ) then raise exception 'Saving a vocab did not create its canonical lexical form'; end if;
  insert into public.vocabs (user_id, word, target_language_code)
    values (owner_id, 'probe', 'ja');
  if (select count(distinct lexeme_id) from public.vocabs where user_id = owner_id and word = 'probe') <> 1 then
    raise exception 'The same lexical entry was duplicated for another target language';
  end if;
  delete from public.vocabs where user_id = owner_id and word = 'probe' and target_language_code = 'ja';
  select lexeme_id into shared_lexeme_id from public.ensure_lexemes(
    '[{"languageCode":"ja","lemma":"食べる","form":"食べました","partOfSpeech":"verb"}]'::jsonb);
  if (select count(*) from public.forms where lexeme_id = shared_lexeme_id and form_kind = 'canonical') <> 1
    or not exists (select 1 from public.forms where lexeme_id = shared_lexeme_id
      and form = '食べました' and form_kind = 'other') then
    raise exception 'Canonical or inflected form was not normalized';
  end if;
  perform public.create_deck('Empty deck');
  if (select count(*) from public.decks where user_id = owner_id) <> 2 then
    raise exception 'Default or empty deck was not saved';
  end if;
  insert into public.vocabs (user_id, word, deck) values (owner_id, 'case probe', 'my WORDS');
  if (select deck from public.vocabs where user_id = owner_id and word = 'case probe') <> 'My words' then
    raise exception 'Deck name was not canonicalized';
  end if;
  delete from public.vocabs where user_id = owner_id and word = 'case probe';
  first_review := public.review_vocab(word_id, 'good', mutation_id);
  repeated_review := public.review_vocab(word_id, 'good', mutation_id);
  if (first_review->>'reps')::integer <> 1 or (repeated_review->>'reps')::integer <> 1
    or repeated_review->>'replayed' <> 'true' then
    raise exception 'Review idempotency failed';
  end if;
  insert into public.sentences (user_id, source_text, client_mutation_id)
    values (owner_id, 'A saved sentence.', gen_random_uuid());
  overview := public.learning_overview();
  if (overview->>'wordCount')::integer <> 1 or (overview->>'sentenceCount')::integer <> 1
    or (overview->>'reviewsLast7Days')::integer <> 1 or (overview->>'deckCount')::integer <> 2
    or (overview->>'newCount')::integer <> 0 or (overview->>'dueCount')::integer <> 0 then
    raise exception 'Overview counts failed: %', overview;
  end if;
  update public.vocabs set due_at = now() - interval '1 second' where id = word_id;
  insert into public.vocabs (user_id, word) values (owner_id, 'unreviewed');
  overview := public.learning_overview();
  if (overview->>'dueCount')::integer <> 1 or (overview->>'newCount')::integer <> 1 then
    raise exception 'Due and new counts overlap: %', overview;
  end if;
  delete from public.vocabs where user_id = owner_id and word = 'unreviewed';
  update public.vocabs set translation = 'newer meaning', phonetic = 'newer pronunciation',
    context = 'Newer context', saved_at = '2026-10-26T00:00:00Z', deck = 'Empty deck' where id = word_id;
  select mutation_revision into original_revision from public.vocabs where id = word_id;
  perform public.upsert_user_vocabs(jsonb_build_array(jsonb_build_object(
    'lexeme_id', (select lexeme_id from public.vocabs where id = word_id), 'target_language_code', 'vi',
    'word', 'probe', 'context', '', 'url', '', 'translation', 'old meaning', 'phonetic', '',
    'saved_at', '2026-10-25T00:00:00Z', 'deck', 'My words')));
  if not exists (select 1 from public.vocabs where id = word_id and context = 'Newer context'
      and translation = 'newer meaning' and phonetic = 'newer pronunciation' and deck = 'Empty deck' and reps = 1) then
    raise exception 'Stale sync overwrote newer content or SRS';
  end if;
  if (select mutation_revision from public.vocabs where id = word_id) = original_revision then
    raise exception 'Upserting a vocab did not refresh its revision';
  end if;
  insert into public.vocabs (user_id, word, deck) values (owner_id, 'temporary', 'Auto deck');
  delete from public.vocabs where user_id = owner_id and word = 'temporary';
  update public.user_preferences set settings = jsonb_set(settings, '{vocabularyDecks}', '["My words"]'::jsonb)
    where user_id = owner_id;
  if not exists (select 1 from public.decks where user_id = owner_id and name = 'Empty deck')
    or not exists (select 1 from public.decks where user_id = owner_id and name = 'Auto deck') then
    raise exception 'Stale preferences removed a deck';
  end if;
  perform public.delete_deck('Empty deck');
  perform set_config('request.jwt.claim.sub', outsider_id::text, true);
  overview := public.learning_overview();
  if (overview->>'wordCount')::integer <> 0 or (overview->>'sentenceCount')::integer <> 0 then
    raise exception 'Overview leaked another account''s data';
  end if;
  begin
    perform public.review_vocab(word_id, 'easy', gen_random_uuid());
    raise exception 'Cross-account review unexpectedly succeeded';
  exception when sqlstate 'P0002' then
    null;
  end;
  perform set_config('test.owner_id', owner_id::text, true);
  perform set_config('test.outsider_id', outsider_id::text, true);
end;
$test$;
select set_config('request.jwt.claim.sub', current_setting('test.owner_id'), true);
set local role authenticated;
do $test$
declare v_id uuid; v_revision uuid; v_new_revision uuid; v_lexeme bigint; v_temp_id uuid;
begin
  perform public.create_deck('Authenticated deck');
  if (select count(*) from public.vocabs) <> 1 or (select count(*) from public.decks) <> 3
    or (select count(*) from public.sentences) <> 1 or (select count(*) from public.reviews) <> 1 then
    raise exception 'Owner cannot read their learning data';
  end if;
  if not exists (select 1 from public.list_decks_with_counts() where name = 'My words' and word_count = 1)
    or not exists (select 1 from public.list_decks_with_counts() where name = 'Authenticated deck' and word_count = 0)
    or (select count(*) from public.list_decks_with_counts()) <> 3 then
    raise exception 'Deck counts omitted a word or an empty deck';
  end if;
  if (select count(*) from public.filter_user_vocabs(p_deck => 'My words', p_search => 'PROBE', p_status => 'due')) <> 1
    or (select count(*) from public.filter_user_vocabs(p_deck => 'Authenticated deck')) <> 0
    or (select count(*) from public.filter_user_vocabs(p_search => 'no such word')) <> 0
    or (select count(*) from public.filter_user_vocabs(p_status => 'new')) <> 0 then
    raise exception 'Vocabulary filters returned incorrect rows';
  end if;
  if not exists (select 1 from public.lexemes where lemma = 'probe' and language_code = 'en') then
    raise exception 'Authenticated user cannot read lexical entries';
  end if;
  begin
    insert into public.lexemes (language_code, lemma, lemma_key) values ('en', 'blocked', 'blocked');
    raise exception 'Direct dictionary write unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
  select id, mutation_revision into v_id, v_revision from public.vocabs where word = 'probe';
  perform set_config('test.vocab_id', v_id::text, true);
  begin
    update public.vocabs set reps = 99 where id = v_id;
    raise exception 'Direct SRS update unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.decks where name_key = 'my words';
    raise exception 'Direct default deck deletion unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.edit_user_vocab(v_id, '{"reps":99}'::jsonb);
    raise exception 'RPC accepted SRS changes';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.edit_user_vocab(v_id, '{"word":"unregistered"}'::jsonb);
    raise exception 'RPC accepted an unregistered word form';
  exception when invalid_parameter_value then null;
  end;
  select lexeme_id into v_lexeme from public.ensure_lexemes(
    '[{"languageCode":"en","lemma":"different","form":"different","partOfSpeech":"unknown"}]'::jsonb);
  begin
    perform public.upsert_user_vocabs(jsonb_build_array(jsonb_build_object(
      'lexeme_id', v_lexeme, 'target_language_code', 'vi', 'word', 'probe', 'saved_at', now())));
    raise exception 'Save RPC accepted a lexeme without the word form';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.edit_user_vocab(v_id, jsonb_build_object('lexeme_id', v_lexeme));
    raise exception 'RPC accepted a lexeme without the word form';
  exception when invalid_parameter_value then null;
  end;
  select lexeme_id into v_lexeme from public.ensure_lexemes(
    '[{"languageCode":"en","lemma":"probe","form":"probed","partOfSpeech":"unknown"}]'::jsonb);
  perform public.edit_user_vocab(v_id, jsonb_build_object('word', 'probed', 'lexeme_id', v_lexeme));
  if not exists (select 1 from public.vocabs where id = v_id and word = 'probed' and reps = 1) then
    raise exception 'Registered surface edit failed or changed review progress';
  end if;
  perform public.edit_user_vocab(v_id, '{"word":"probe"}'::jsonb);
  perform public.edit_user_vocab(v_id, '{"context":"Edited through RPC"}'::jsonb);
  select mutation_revision into v_new_revision from public.vocabs where id = v_id;
  if v_new_revision = v_revision or (select reps from public.vocabs where id = v_id) <> 1 then
    raise exception 'Word edit did not preserve SRS and update the revision';
  end if;
  if public.delete_user_vocab(v_id, v_revision) <> 'changed' then
    raise exception 'Stale delete did not preserve the newer word';
  end if;
  perform public.edit_user_vocab(v_id, '{"context":"Newer context"}'::jsonb);
  perform public.move_user_vocabs(array[v_id], 'Authenticated deck');
  if (select deck from public.vocabs where id = v_id) <> 'Authenticated deck' then
    raise exception 'Batch move did not update the owner word';
  end if;
  perform public.move_user_vocabs(array[v_id], 'My words');
  select lexeme_id into v_lexeme from public.ensure_lexemes(
    '[{"languageCode":"en","lemma":"rpc probe","form":"rpc probe","partOfSpeech":"unknown"}]'::jsonb);
  perform public.upsert_user_vocabs(jsonb_build_array(
    jsonb_build_object('lexeme_id', v_lexeme, 'target_language_code', 'vi', 'word', 'rpc probe', 'saved_at', now()),
    jsonb_build_object('lexeme_id', v_lexeme, 'target_language_code', 'ja', 'word', 'rpc probe', 'saved_at', now())));
  perform public.delete_user_vocabs(p_word => 'RPC probe', p_target_language => 'ja');
  if (select count(*) from public.vocabs where word = 'rpc probe') <> 1
    or not exists (select 1 from public.vocabs where word = 'rpc probe' and target_language_code = 'vi') then
    raise exception 'Name deletion did not preserve other target languages';
  end if;
  select id into v_temp_id from public.vocabs where word = 'rpc probe';
  if not exists (select 1 from public.delete_user_vocabs(array[v_temp_id])) then
    raise exception 'Batch deletion did not remove owner word';
  end if;
end;
$test$;
reset role;
select set_config('request.jwt.claim.sub', current_setting('test.outsider_id'), true);
set local role authenticated;
do $test$
begin
  if (select count(*) from public.vocabs) <> 0 or (select count(*) from public.decks) <> 1
    or (select count(*) from public.sentences) <> 0 or (select count(*) from public.reviews) <> 0 then
    raise exception 'RLS leaked another account''s learning data';
  end if;
  if (select count(*) from public.list_decks_with_counts()) <> 1
    or not exists (select 1 from public.list_decks_with_counts() where name = 'My words' and word_count = 0) then
    raise exception 'Deck counts leaked another account''s words or decks';
  end if;
  if exists (select 1 from public.filter_user_vocabs(p_deck => 'My words')) then
    raise exception 'Filtered vocabulary leaked another account''s words';
  end if;
  begin
    insert into public.sentences (user_id, source_text)
      values (current_setting('test.owner_id')::uuid, 'Not mine');
    raise exception 'Cross-account sentence insert unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
  perform public.upsert_user_vocabs(jsonb_build_array(jsonb_build_object(
    'user_id', current_setting('test.owner_id'),
    'lexeme_id', (select id from public.lexemes where lemma = 'probe' and language_code = 'en' limit 1),
    'target_language_code', 'vi', 'word', 'probe', 'context', 'outsider context',
    'saved_at', now(), 'deck', 'My words')));
  if (select count(*) from public.vocabs) <> 1 then
    raise exception 'RPC did not scope inserted vocab to the authenticated account';
  end if;
  if exists (select 1 from public.edit_user_vocab(current_setting('test.vocab_id')::uuid, '{"context":"stolen"}'::jsonb))
    or exists (select 1 from public.move_user_vocabs(array[current_setting('test.vocab_id')::uuid], 'My words'))
    or exists (select 1 from public.delete_user_vocabs(array[current_setting('test.vocab_id')::uuid]))
    or public.delete_user_vocab(current_setting('test.vocab_id')::uuid) <> 'missing' then
    raise exception 'Word mutation RPC accessed another account';
  end if;
end;
$test$;
reset role;
do $test$
begin
  if (select context from public.vocabs where user_id = current_setting('test.owner_id')::uuid and word = 'probe') <> 'Newer context' then
    raise exception 'RPC modified another account''s vocab';
  end if;
end;
$test$;
-- Paired with the TypeScript SM-2 cases; no existing user schedule is modified.
do $test$
declare
  owner_id uuid := current_setting('test.owner_id')::uuid;
  word_id uuid;
  result jsonb;
begin
  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  insert into public.vocabs (user_id, word, interval_days, ease_factor, reps, review_stage)
    values (owner_id, 'srs parity fixture', 1, 2.50, 1, 'review') returning id into word_id;
  result := public.review_vocab(word_id, 'easy', gen_random_uuid());
  if (result->>'intervalDays')::integer <> 7 then raise exception 'Easy parity failed: %', result; end if;
  update public.vocabs set interval_days = 25, ease_factor = 2.30, reps = 2 where id = word_id;
  result := public.review_vocab(word_id, 'good', gen_random_uuid());
  if (result->>'intervalDays')::integer <> 58 then raise exception 'Good rounding parity failed: %', result; end if;
  update public.vocabs set interval_days = 175, ease_factor = 8.20, reps = 1 where id = word_id;
  result := public.review_vocab(word_id, 'easy', gen_random_uuid());
  if (result->>'intervalDays')::integer <> 1866 then raise exception 'Easy rounding parity failed: %', result; end if;
  update public.vocabs set interval_days = 1, ease_factor = 9.99, reps = 1 where id = word_id;
  result := public.review_vocab(word_id, 'easy', gen_random_uuid());
  if (result->>'easeFactor')::numeric <> 9.99 then raise exception 'Ease cap parity failed: %', result; end if;
end;
$test$;
rollback;
