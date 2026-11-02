-- A deletion staged on one surface must not remove a later save from another.
-- UUIDs avoid timestamp precision and clock-order assumptions across clients.
alter table public.vocabs
  add column mutation_revision uuid not null default gen_random_uuid();

create function public.refresh_vocab_mutation_revision() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.mutation_revision := gen_random_uuid();
  return new;
end;
$$;

create trigger vocab_mutation_revision
  before update on public.vocabs
  for each row execute function public.refresh_vocab_mutation_revision();
