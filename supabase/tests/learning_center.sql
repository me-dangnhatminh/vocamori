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
begin
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, created_at, updated_at)
    values
      (owner_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
        'lingora-owner-probe@example.invalid', '', now(), now()),
      (outsider_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
        'lingora-outsider-probe@example.invalid', '', now(), now());
  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  insert into public.vocabs (user_id, word, context, url)
    values (owner_id, 'probe', 'A probe sentence.', '') returning id into word_id;
  perform public.create_book('Empty book');
  if (select count(*) from public.books where user_id = owner_id) <> 2 then
    raise exception 'Default or empty book was not saved';
  end if;
  insert into public.vocabs (user_id, word, book) values (owner_id, 'case probe', 'my WORDS');
  if (select book from public.vocabs where user_id = owner_id and word = 'case probe') <> 'My words' then
    raise exception 'Book name was not canonicalized';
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
    or (overview->>'reviewsLast7Days')::integer <> 1 or (overview->>'bookCount')::integer <> 2 then
    raise exception 'Overview counts failed: %', overview;
  end if;
  insert into public.vocabs (user_id, word, book) values (owner_id, 'temporary', 'Auto book');
  delete from public.vocabs where user_id = owner_id and word = 'temporary';
  update public.user_preferences set settings = jsonb_set(settings, '{vocabularyBooks}', '["My words"]'::jsonb)
    where user_id = owner_id;
  if exists (select 1 from public.books where user_id = owner_id and name = 'Empty book')
    or not exists (select 1 from public.books where user_id = owner_id and name = 'Auto book') then
    raise exception 'Book removal or empty auto-created book preservation failed';
  end if;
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
begin
  perform public.create_book('Authenticated book');
  if (select count(*) from public.vocabs) <> 1 or (select count(*) from public.books) <> 3
    or (select count(*) from public.sentences) <> 1 or (select count(*) from public.reviews) <> 1 then
    raise exception 'Owner cannot read their learning data';
  end if;
end;
$test$;
reset role;
select set_config('request.jwt.claim.sub', current_setting('test.outsider_id'), true);
set local role authenticated;
do $test$
begin
  if (select count(*) from public.vocabs) <> 0 or (select count(*) from public.books) <> 1
    or (select count(*) from public.sentences) <> 0 or (select count(*) from public.reviews) <> 0 then
    raise exception 'RLS leaked another account''s learning data';
  end if;
  begin
    insert into public.sentences (user_id, source_text)
      values (current_setting('test.owner_id')::uuid, 'Not mine');
    raise exception 'Cross-account sentence insert unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
end;
$test$;
rollback;
