-- Aggregate on the database so a large vocabulary does not require one
-- PostgREST request per 1,000 words just to render the deck list.
create function public.list_decks_with_counts()
returns table(name text, word_count bigint)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'Sign in required' using errcode = '28000'; end if;
  return query
    with counts as (
      select v.deck, count(*) as amount
      from public.vocabs v
      where v.user_id = v_user
      group by v.deck
    )
    select coalesce(d.name, c.deck), coalesce(c.amount, 0::bigint)
    from (select * from public.decks where user_id = v_user) d
    full join counts c on c.deck = d.name
    order by d.created_at asc nulls last, d.id asc nulls last, c.deck asc;
end;
$$;

revoke all on function public.list_decks_with_counts() from public, anon;
grant execute on function public.list_decks_with_counts() to authenticated;
