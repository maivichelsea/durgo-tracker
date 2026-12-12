-- Durgo · suscripciones que se repiten cada mes (Netflix, Spotify, gimnasio…).
-- Pégalo en Supabase → SQL Editor → Run. Se puede correr más de una vez.
-- Necesita lo de schema.sql (la función touch_synced_at).

create table if not exists public.recurring (
  id                 uuid primary key,
  user_id            uuid not null default auth.uid() references auth.users (id) on delete cascade,
  card_id            uuid not null,
  amount             bigint not null check (amount >= 0),
  description        text not null default '',
  category           text,
  day                smallint not null check (day between 1 and 31),  -- día del cobro
  start_month        text not null check (start_month ~ '^\d{4}-\d{2}$'),
  through_month      text not null check (through_month ~ '^\d{4}-\d{2}$'),  -- último mes ya registrado
  active             boolean not null default true,  -- false = pausada
  first_movement_id  uuid,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  deleted            boolean not null default false,
  synced_at          timestamptz not null default now()
);

create index if not exists recurring_user_synced on public.recurring (user_id, synced_at);

drop trigger if exists recurring_touch on public.recurring;
create trigger recurring_touch before insert or update on public.recurring
  for each row execute function public.touch_synced_at();

revoke all on public.recurring from anon;
grant select, insert, update, delete on public.recurring to authenticated;

alter table public.recurring enable row level security;
drop policy if exists "recurring: dueño" on public.recurring;
create policy "recurring: dueño" on public.recurring
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'recurring') then
    alter publication supabase_realtime add table public.recurring;
  end if;
end $$;
