-- Cloud-synced user YouTube transcripts (8-track quota per CONFLICT-014)
-- and Spaced Repetition (SM-2) support for saved sentences (T-14b).

create table if not exists public.user_transcripts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  video_id text not null check (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  language text not null check (language ~ '^[a-z]{2,3}(?:-[A-Za-z]{2,4})?$'),
  source_kind text not null check (source_kind in ('paste', 'file', 'extension')),
  cues jsonb not null check (jsonb_typeof(cues) = 'array' and jsonb_array_length(cues) between 1 and 500 and octet_length(cues::text) <= 204800),
  saved_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, video_id, language, source_kind)
);

create index if not exists idx_user_transcripts_user_saved
  on public.user_transcripts (user_id, saved_at desc, id asc);

alter table public.user_transcripts enable row level security;

drop policy if exists user_transcripts_select_own on public.user_transcripts;
create policy user_transcripts_select_own on public.user_transcripts
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists user_transcripts_delete_own on public.user_transcripts;
create policy user_transcripts_delete_own on public.user_transcripts
  for delete to authenticated
  using ((select auth.uid()) = user_id);

revoke all on table public.user_transcripts from public, anon;
grant select, delete on table public.user_transcripts to authenticated;

create or replace function public.save_user_transcript(
  p_video_id text,
  p_language text,
  p_source_kind text,
  p_cues jsonb
)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_now timestamptz := now();
  v_evicted integer := 0;
  v_total integer := 0;
begin
  if v_user is null then raise exception 'Sign in required' using errcode = '28000'; end if;
  if p_video_id is null or p_video_id !~ '^[A-Za-z0-9_-]{11}$'
     or p_language is null or p_language !~ '^[a-z]{2,3}(?:-[A-Za-z]{2,4})?$'
     or p_source_kind not in ('paste', 'file', 'extension')
     or p_cues is null or jsonb_typeof(p_cues) <> 'array'
     or jsonb_array_length(p_cues) < 1 or jsonb_array_length(p_cues) > 500
     or octet_length(p_cues::text) > 204800 then
    raise exception 'Invalid transcript' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('user_transcripts:' || v_user::text));

  insert into public.user_transcripts (user_id, video_id, language, source_kind, cues, saved_at, updated_at)
  values (v_user, p_video_id, p_language, p_source_kind, p_cues, v_now, v_now)
  on conflict (user_id, video_id, language, source_kind)
  do update set cues = excluded.cues, saved_at = excluded.saved_at, updated_at = excluded.updated_at;

  -- Enforce canonical 8-track quota (CONFLICT-014 / REQ-016) by evicting oldest tracks.
  with ranked as (
    select id, row_number() over (order by saved_at desc, id asc) as rn
    from public.user_transcripts
    where user_id = v_user
  ),
  deleted as (
    delete from public.user_transcripts
    where id in (select id from ranked where rn > 8)
    returning id
  )
  select count(*) into v_evicted from deleted;

  select count(*) into v_total from public.user_transcripts where user_id = v_user;

  return jsonb_build_object(
    'savedAt', v_now,
    'totalSaved', v_total,
    'evictedCount', v_evicted
  );
end;
$$;

revoke all on function public.save_user_transcript(text, text, text, jsonb) from public, anon;
grant execute on function public.save_user_transcript(text, text, text, jsonb) to authenticated;

-- Sentence SRS columns & idempotent review log (matching review_vocab SM-2 parity)
alter table public.sentences
  add column if not exists review_stage text not null default 'new' check (review_stage in ('new', 'learning', 'review', 'mastered')),
  add column if not exists interval_days integer not null default 0 check (interval_days >= 0),
  add column if not exists ease_factor numeric(4,2) not null default 2.50 check (ease_factor >= 1.30 and ease_factor <= 9.99),
  add column if not exists reps integer not null default 0 check (reps >= 0),
  add column if not exists lapses integer not null default 0 check (lapses >= 0),
  add column if not exists due_at timestamptz not null default now(),
  add column if not exists last_reviewed_at timestamptz;

create index if not exists idx_sentences_user_due
  on public.sentences (user_id, due_at asc, id asc);

create table if not exists public.sentence_reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  sentence_id uuid not null references public.sentences(id) on delete cascade,
  client_mutation_id uuid not null,
  grade text not null check (grade in ('again', 'hard', 'good', 'easy')),
  reviewed_at timestamptz not null default now(),
  unique (user_id, client_mutation_id)
);

create index if not exists idx_sentence_reviews_user_recent
  on public.sentence_reviews (user_id, reviewed_at desc, id asc);

alter table public.sentence_reviews enable row level security;

drop policy if exists sentence_reviews_select_own on public.sentence_reviews;
create policy sentence_reviews_select_own on public.sentence_reviews
  for select to authenticated
  using ((select auth.uid()) = user_id);

revoke all on table public.sentence_reviews from public, anon;
grant select on table public.sentence_reviews to authenticated;

create or replace function public.review_sentence(p_sentence_id uuid, p_grade text, p_mutation_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_sentence public.sentences%rowtype;
  v_existing public.sentence_reviews%rowtype;
  v_interval integer;
  v_ease numeric(4,2);
  v_reps integer;
  v_lapses integer;
  v_stage text;
  v_due timestamptz;
  v_now timestamptz := now();
begin
  if v_user is null then raise exception 'Sign in required' using errcode = '28000'; end if;
  if p_grade not in ('again', 'hard', 'good', 'easy') or p_mutation_id is null then
    raise exception 'Invalid review' using errcode = '22023';
  end if;
  select * into v_sentence from public.sentences
    where id = p_sentence_id and user_id = v_user for update;
  if not found then raise exception 'Sentence not found' using errcode = 'P0002'; end if;
  select * into v_existing from public.sentence_reviews
    where user_id = v_user and client_mutation_id = p_mutation_id;
  if found then
    if v_existing.sentence_id <> p_sentence_id or v_existing.grade <> p_grade then
      raise exception 'Mutation ID already used' using errcode = '23505';
    end if;
    return jsonb_build_object(
      'sentenceId', p_sentence_id, 'dueAt', v_sentence.due_at,
      'stage', v_sentence.review_stage, 'intervalDays', v_sentence.interval_days,
      'easeFactor', v_sentence.ease_factor, 'reps', v_sentence.reps, 'lapses', v_sentence.lapses,
      'lastReviewedAt', v_sentence.last_reviewed_at, 'replayed', true
    );
  end if;

  v_ease := v_sentence.ease_factor;
  v_reps := v_sentence.reps;
  v_lapses := v_sentence.lapses;
  if p_grade = 'again' then
    v_interval := 0;
    v_ease := greatest(1.30, v_ease - 0.20);
    v_reps := 0;
    v_lapses := v_lapses + 1;
    v_stage := 'learning';
    v_due := v_now + interval '10 minutes';
  elsif p_grade = 'hard' then
    v_interval := case when v_reps = 0 then 1 else greatest(1, round(v_sentence.interval_days * 1.2)::integer) end;
    v_ease := greatest(1.30, v_ease - 0.15);
    v_reps := v_reps + 1;
    v_stage := case when v_interval >= 14 then 'mastered' else 'review' end;
    v_due := v_now + v_interval * interval '1 day';
  elsif p_grade = 'good' then
    v_interval := case when v_reps = 0 then 1 when v_reps = 1 then 3
      else greatest(2, round(v_sentence.interval_days * v_ease)::integer) end;
    v_reps := v_reps + 1;
    v_stage := case when v_interval >= 14 then 'mastered' else 'review' end;
    v_due := v_now + v_interval * interval '1 day';
  else
    v_interval := case when v_reps = 0 then 4
      else greatest(4, round(greatest(v_sentence.interval_days, 2) * v_ease * 1.3)::integer) end;
    v_ease := least(9.99, v_ease + 0.15);
    v_reps := v_reps + 1;
    v_stage := case when v_interval >= 10 then 'mastered' else 'review' end;
    v_due := v_now + v_interval * interval '1 day';
  end if;

  update public.sentences set review_stage = v_stage, interval_days = v_interval,
    ease_factor = v_ease, reps = v_reps, lapses = v_lapses, due_at = v_due,
    last_reviewed_at = v_now where id = p_sentence_id and user_id = v_user;
  insert into public.sentence_reviews (user_id, sentence_id, client_mutation_id, grade, reviewed_at)
    values (v_user, p_sentence_id, p_mutation_id, p_grade, v_now);

  return jsonb_build_object(
    'sentenceId', p_sentence_id, 'dueAt', v_due,
    'stage', v_stage, 'intervalDays', v_interval,
    'easeFactor', v_ease, 'reps', v_reps, 'lapses', v_lapses,
    'lastReviewedAt', v_now, 'replayed', false
  );
end;
$$;

revoke all on function public.review_sentence(uuid, text, uuid) from public, anon;
grant execute on function public.review_sentence(uuid, text, uuid) to authenticated;
