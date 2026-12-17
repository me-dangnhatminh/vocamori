-- No client wall clock can supersede a committed deletion.
begin;
do $test$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  original uuid;
  revision uuid;
  lexeme bigint;
  candidate jsonb;
  other_target jsonb;
  confirmation text;
  next_confirmation text;
begin
  insert into auth.users(id, email) values (a, a::text || '@example.invalid'), (b, b::text || '@example.invalid');
  perform set_config('request.jwt.claim.sub', a::text, true);
  if has_table_privilege('anon', 'public.vocab_deletions', 'SELECT')
    or has_table_privilege('authenticated', 'public.vocab_deletions', 'SELECT, INSERT, UPDATE, DELETE')
    or not (select relrowsecurity from pg_class where oid = 'public.vocab_deletions'::regclass)
  then raise exception 'Deletion markers require authenticated RPC access'; end if;

  insert into public.vocabs(user_id, word, target_language_code) values (a, 'memory', 'vi')
    returning id, lexeme_id into original, lexeme;
  perform public.review_vocab(original, 'good', gen_random_uuid());
  select mutation_revision into revision from public.vocabs where id = original;
  if public.delete_user_vocab(original, gen_random_uuid()) <> 'changed'
    or exists(select 1 from public.vocab_deletions where user_id = a)
  then raise exception 'A stale delete must not leave a marker'; end if;
  if public.delete_user_vocab(original, revision) <> 'deleted' then raise exception 'Delete failed'; end if;

  candidate := jsonb_build_object('lexeme_id', lexeme, 'target_language_code', 'vi', 'word', 'memory',
    'saved_at', now() + interval '12 hours');
  other_target := candidate || '{"target_language_code":"ja"}'::jsonb;
  begin
    perform public.upsert_user_vocabs(jsonb_build_array(other_target, candidate));
    raise exception 'A late capture recreated the word';
  exception when sqlstate 'PT409' then
    get stacked diagnostics confirmation = pg_exception_detail;
  end;
  if confirmation::uuid is null or exists(select 1 from public.vocabs where user_id = a)
    then raise exception 'Batch was not rejected atomically'; end if;

  perform set_config('request.jwt.claim.sub', b::text, true);
  perform public.upsert_user_vocabs(jsonb_build_array(candidate));
  perform set_config('request.jwt.claim.sub', a::text, true);
  perform public.upsert_user_vocabs(jsonb_build_array(other_target));
  if not exists(select 1 from public.vocab_deletions where user_id = a and deletion_id = confirmation::uuid)
    then raise exception 'Another account or target consumed the deletion'; end if;
  candidate := candidate || jsonb_build_object('deletion_id', confirmation);
  perform public.upsert_user_vocabs(jsonb_build_array(candidate));
  perform public.upsert_user_vocabs(jsonb_build_array(candidate));
  if not exists(select 1 from public.vocabs where user_id = a and lexeme_id = lexeme
    and target_language_code = 'vi' and id <> original and reps = 0 and review_stage = 'new')
    or exists(select 1 from public.vocab_deletions where user_id = a)
  then raise exception 'Explicit new save must start a fresh schedule'; end if;
  perform public.delete_user_vocabs(p_word => 'memory', p_target_language => 'vi');
  begin
    perform public.upsert_user_vocabs(jsonb_build_array(candidate));
    raise exception 'An old confirmation replaced a more recent deletion';
  exception when sqlstate 'PT409' then
    get stacked diagnostics next_confirmation = pg_exception_detail;
  end;
  if next_confirmation is null or next_confirmation = confirmation then raise exception 'Confirmation was reused'; end if;
  if (select count(*) from public.vocabs where user_id = b) <> 1
    or (select count(*) from public.vocabs where user_id = a) <> 1 then raise exception 'Deletion was not scoped'; end if;
  delete from auth.users where id = a;
  if exists(select 1 from public.vocab_deletions where user_id = a) then raise exception 'Markers survived account deletion'; end if;
end;
$test$;
rollback;
