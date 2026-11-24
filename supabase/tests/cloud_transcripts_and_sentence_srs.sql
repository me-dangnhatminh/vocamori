-- Run against a disposable database after all migrations. Every fixture rolls back.
begin;

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, created_at, updated_at)
values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'cloud-owner@example.invalid', '', now(), now()),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'cloud-other@example.invalid', '', now(), now());

select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true);
set local role authenticated;
do $test$
declare
  i integer;
  result jsonb;
begin
  for i in 1..8 loop
    result := public.save_user_transcript('v' || lpad(i::text, 10, '0'), 'en', 'paste',
      '[{"startMs":0,"endMs":1000,"sourceText":"Sample caption"}]'::jsonb);
    if (result->>'totalSaved')::integer <> i or (result->>'evictedCount')::integer <> 0 then
      raise exception 'Unexpected transcript count while filling quota: %', result;
    end if;
  end loop;
end;
$test$;

-- Give the oldest track a distinct timestamp: now() is constant throughout this test transaction.
reset role;
update public.user_transcripts set saved_at = now() - interval '1 minute'
where user_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and video_id = 'v0000000001';
set local role authenticated;
do $test$
declare result jsonb;
begin
  result := public.save_user_transcript('v0000000009', 'en', 'paste',
    '[{"startMs":0,"endMs":1000,"sourceText":"Ninth caption"}]'::jsonb);
  if (result->>'totalSaved')::integer <> 8 or (result->>'evictedCount')::integer <> 1
    or exists (select 1 from public.user_transcripts where video_id = 'v0000000001')
    or not exists (select 1 from public.user_transcripts where video_id = 'v0000000009') then
    raise exception 'Ninth transcript did not evict the oldest track: %', result;
  end if;
end;
$test$;

insert into public.sentences (id, user_id, source_text)
values
  ('10000000-0000-4000-8000-000000000001', auth.uid(), 'Again fixture'),
  ('10000000-0000-4000-8000-000000000002', auth.uid(), 'Hard fixture'),
  ('10000000-0000-4000-8000-000000000003', auth.uid(), 'Good fixture'),
  ('10000000-0000-4000-8000-000000000004', auth.uid(), 'Easy fixture');
do $test$
declare result jsonb; replay jsonb; v_grade text; v_sentence_id uuid; v_mutation_id uuid;
begin
  for v_grade, v_sentence_id, v_mutation_id in
    select * from (values
      ('again', '10000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000001'::uuid),
      ('hard', '10000000-0000-4000-8000-000000000002'::uuid, '20000000-0000-4000-8000-000000000002'::uuid),
      ('good', '10000000-0000-4000-8000-000000000003'::uuid, '20000000-0000-4000-8000-000000000003'::uuid),
      ('easy', '10000000-0000-4000-8000-000000000004'::uuid, '20000000-0000-4000-8000-000000000004'::uuid)
    ) as cases(grade, sentence_id, mutation_id)
  loop
    result := public.review_sentence(v_sentence_id, v_grade, v_mutation_id);
    replay := public.review_sentence(v_sentence_id, v_grade, v_mutation_id);
    if (result->>'replayed')::boolean or not (replay->>'replayed')::boolean
      or (result->>'intervalDays')::integer <> (case v_grade when 'again' then 0 when 'easy' then 4 else 1 end)
      or (result->>'reps')::integer <> (case v_grade when 'again' then 0 else 1 end)
      or (result->>'lapses')::integer <> (case v_grade when 'again' then 1 else 0 end)
      or (select count(*) from public.sentence_reviews where sentence_reviews.sentence_id = v_sentence_id) <> 1 then
      raise exception 'Sentence review or replay failed for %: %, %', v_grade, result, replay;
    end if;
  end loop;
end;
$test$;

select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', true);
do $test$
declare result jsonb; deleted integer;
begin
  if exists (select 1 from public.user_transcripts) or exists (select 1 from public.sentences)
    or exists (select 1 from public.sentence_reviews) then
    raise exception 'Cloud transcript or sentence data leaked across accounts';
  end if;
  delete from public.user_transcripts where video_id = 'v0000000009';
  get diagnostics deleted = row_count;
  if deleted <> 0 then raise exception 'Another account deleted a transcript'; end if;
  begin
    perform public.review_sentence('10000000-0000-4000-8000-000000000001', 'good', gen_random_uuid());
    raise exception 'Another account reviewed a sentence';
  exception when no_data_found then null;
  end;
  result := public.save_user_transcript('v0000000009', 'vi', 'file',
    '[{"startMs":0,"endMs":1000,"sourceText":"Other account"}]'::jsonb);
  if (result->>'totalSaved')::integer <> 1 then raise exception 'Account quotas were mixed: %', result; end if;
end;
$test$;

reset role;
rollback;
