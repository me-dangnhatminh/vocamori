alter table public.vocabulary
  add column if not exists book text not null default 'My words'
  check (char_length(book) between 1 and 60);

create index if not exists vocabulary_user_book_idx
  on public.vocabulary (user_id, book, saved_at desc);
