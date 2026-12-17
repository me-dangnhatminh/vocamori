-- Run after migrations; all fixtures are rolled back.
begin;
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, created_at, updated_at)
values ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'vocamori-recall-settings@example.invalid', '', now(), now()),
 ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'vocamori-recall-other@example.invalid', '', now(), now());
select set_config('request.jwt.claim.sub', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', true);
set local role authenticated;
do $test$
declare value jsonb;
begin
  perform public.merge_user_preferences('{"sourceLanguage":"en","recallSettings":{"First":{"mode":"recall"}}}'::jsonb);
  perform public.merge_user_preferences('{"targetLanguage":"vi","recallSettings":{"Second":{"mode":"quiz"}}}'::jsonb);
  select settings into value from public.user_preferences where user_id = auth.uid();
  if value->>'sourceLanguage' <> 'en' or value->>'targetLanguage' <> 'vi'
    or value #>> '{recallSettings,First,mode}' <> 'recall' or value #>> '{recallSettings,Second,mode}' <> 'quiz' then
    raise exception 'Preference patches lost unrelated fields: %', value;
  end if;
  perform public.merge_user_preferences('{"recallSettings":{"First":null}}'::jsonb);
  select settings into value from public.user_preferences where user_id = auth.uid();
  if value->'recallSettings' ? 'First' or value #>> '{recallSettings,Second,mode}' <> 'quiz' then
    raise exception 'Deck removal lost unrelated settings: %', value;
  end if;
end;
$test$;
select set_config('request.jwt.claim.sub', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', true);
do $test$
declare value jsonb;
begin
  perform public.merge_user_preferences('{"targetLanguage":"ja","recallSettings":{"Other":{"mode":"recall"}}}'::jsonb);
  select settings into value from public.user_preferences where user_id = auth.uid();
  if value->>'targetLanguage' <> 'ja' or value #>> '{recallSettings,Other,mode}' <> 'recall'
    or value #> '{recallSettings,Second}' is not null then
    raise exception 'Preferences crossed account boundaries: %', value;
  end if;
end;
$test$;
reset role;
rollback;
