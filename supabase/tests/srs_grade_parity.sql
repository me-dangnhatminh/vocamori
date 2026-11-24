-- Paired with the first-review TypeScript cases in packages/shared/tests/shared.test.cjs.
-- Run after migrations against a disposable database. All fixtures roll back.
begin;
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, created_at, updated_at)
values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'srs-parity@example.invalid', '', now(), now());
select set_config('request.jwt.claim.sub', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', true);

do $test$
declare
  v_grade text;
  v_stage text;
  v_interval integer;
  v_ease numeric;
  v_reps integer;
  v_lapses integer;
  v_id uuid;
  v_result jsonb;
begin
  for v_grade, v_stage, v_interval, v_ease, v_reps, v_lapses in
    select * from (values
      ('again', 'learning', 0, 2.30::numeric, 0, 1),
      ('hard',  'review',   1, 2.35::numeric, 1, 0),
      ('good',  'review',   1, 2.50::numeric, 1, 0),
      ('easy',  'review',   4, 2.65::numeric, 1, 0)
    ) as cases(grade, stage, interval_days, ease_factor, reps, lapses)
  loop
    insert into public.vocabs(user_id, word) values (auth.uid(), 'parity ' || v_grade) returning id into v_id;
    v_result := public.review_vocab(v_id, v_grade, gen_random_uuid());
    if v_result->>'stage' <> v_stage or (v_result->>'intervalDays')::integer <> v_interval
      or (v_result->>'easeFactor')::numeric <> v_ease or (v_result->>'reps')::integer <> v_reps
      or (v_result->>'lapses')::integer <> v_lapses then
      raise exception 'First review parity failed for %: %', v_grade, v_result;
    end if;
  end loop;
end;
$test$;
rollback;
