-- Optional server-side filters for paginated vocabulary lists.  SECURITY
-- INVOKER retains the caller's RLS visibility on both vocabularies and lexemes.
create function public.filter_user_vocabs(p_deck text default null, p_search text default null, p_status text default null)
returns setof public.vocabs language sql stable security invoker set search_path = public, pg_temp as $$
  select v.* from public.vocabs v
  join public.lexemes l on l.id = v.lexeme_id
  where v.user_id = (select auth.uid())
    and (p_deck is null or v.deck = p_deck)
    and (p_search is null or position(lower(p_search) in lower(v.word || ' ' || v.translation || ' ' || v.context || ' ' || l.part_of_speech)) > 0)
    and (p_status is null or p_status = 'all'
      or (p_status = 'new' and v.review_stage = 'new')
      or (p_status = 'learning' and v.review_stage = 'learning')
      or (p_status = 'due' and v.review_stage <> 'new' and v.due_at <= now())
      or (p_status = 'review' and v.review_stage = 'review' and v.due_at > now())
      or (p_status = 'mastered' and v.review_stage = 'mastered' and v.due_at > now()));
$$;
revoke all on function public.filter_user_vocabs(text, text, text) from public, anon;
grant execute on function public.filter_user_vocabs(text, text, text) to authenticated;
