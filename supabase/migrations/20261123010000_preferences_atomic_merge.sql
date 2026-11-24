-- Merge preference patches in one statement so concurrent devices cannot
-- replace unrelated fields or unrelated Deck study settings.
create function public.merge_user_preferences(p_patch jsonb)
returns table(settings jsonb, updated_at timestamptz)
language plpgsql security invoker set search_path = public, pg_temp as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'Sign in required' using errcode = '28000'; end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' or p_patch = '{}'::jsonb
    or (p_patch ? 'recallSettings' and jsonb_typeof(p_patch->'recallSettings') <> 'object') then
    raise exception 'Invalid preferences' using errcode = '22023';
  end if;
  return query
    insert into public.user_preferences as preferences (user_id, settings, updated_at)
    values (v_user, case when p_patch ? 'recallSettings'
      then jsonb_set(p_patch, '{recallSettings}', jsonb_strip_nulls(p_patch->'recallSettings')) else p_patch end, now())
    on conflict (user_id) do update set
      settings = case when p_patch ? 'recallSettings' then
        jsonb_set(preferences.settings || (p_patch - 'recallSettings'), '{recallSettings}',
          jsonb_strip_nulls((case when jsonb_typeof(preferences.settings->'recallSettings') = 'object'
            then preferences.settings->'recallSettings' else '{}'::jsonb end) || (p_patch->'recallSettings')))
        else preferences.settings || p_patch end,
      updated_at = now()
    returning preferences.settings, preferences.updated_at;
end;
$$;
revoke all on function public.merge_user_preferences(jsonb) from public, anon;
grant execute on function public.merge_user_preferences(jsonb) to authenticated;
