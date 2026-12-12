-- ════════════════════════════════════════════════════════════════════
-- Durgo · esquema de Supabase
-- Pégalo completo en Supabase → SQL Editor → New query → Run.
-- Se puede correr más de una vez sin romper nada.
-- ════════════════════════════════════════════════════════════════════

-- ───────── Tarjetas ─────────
create table if not exists public.cards (
  id           uuid primary key,
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind         text not null check (kind in ('credit', 'debit', 'wallet', 'cash')),
  name         text not null,
  issuer       text not null default '',
  last4        text not null default '' check (last4 = '' or last4 ~ '^[0-9]{4}$'),
  photo_path   text,                       -- ruta en el bucket card-photos
  color        int  not null default 0,
  base_balance bigint not null default 0,  -- crédito: deuda de apertura; otras: saldo de apertura
  credit       jsonb,                      -- { limit, cutDay, payDay, rate, rateKind }
  fee          jsonb not null default '{"mode":"none","amount":0,"threshold":0}',
  remind_days  int  not null default 0,
  sort_order   int  not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),  -- hora del cambio en el dispositivo (gana el último)
  deleted      boolean not null default false,       -- borrado suave para que otros dispositivos se enteren
  synced_at    timestamptz not null default now()    -- la pone el servidor; los dispositivos piden "lo nuevo desde"
);

-- ───────── Movimientos ─────────
create table if not exists public.movements (
  id          uuid primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  card_id     uuid not null,
  kind        text not null check (kind in ('expense', 'income', 'payment', 'refund', 'adjust', 'transfer')),
  amount      bigint not null,  -- solo ajustes y transferencias llevan signo (ver restricción abajo)
  description text not null default '',
  category    text,  -- id de categoría (ver src/data/categories.ts); null si no tiene
  link_id     uuid,  -- une las partes de una transferencia
  date        date not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted     boolean not null default false,
  synced_at   timestamptz not null default now()
);

alter table public.movements drop constraint if exists movements_amount_check;
alter table public.movements add constraint movements_amount_check check (kind in ('adjust', 'transfer') or amount >= 0);

create index if not exists cards_user_synced on public.cards (user_id, synced_at);
create index if not exists movements_user_synced on public.movements (user_id, synced_at);
create index if not exists movements_user_card_date on public.movements (user_id, card_id, date desc);

-- synced_at siempre la decide el servidor (no el reloj del teléfono).
create or replace function public.touch_synced_at() returns trigger
language plpgsql as $$
begin
  new.synced_at := clock_timestamp();
  return new;
end $$;

drop trigger if exists cards_touch on public.cards;
create trigger cards_touch before insert or update on public.cards
  for each row execute function public.touch_synced_at();

drop trigger if exists movements_touch on public.movements;
create trigger movements_touch before insert or update on public.movements
  for each row execute function public.touch_synced_at();

-- ───────── Acceso: solo usuarios con sesión (los proyectos nuevos no lo dan por defecto) ─────────
revoke all on public.cards, public.movements from anon;
grant select, insert, update, delete on public.cards, public.movements to authenticated;

-- ───────── Reglas: cada usuario solo ve y toca lo suyo ─────────
alter table public.cards enable row level security;
alter table public.movements enable row level security;

drop policy if exists "cards: dueño" on public.cards;
create policy "cards: dueño" on public.cards
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "movements: dueño" on public.movements;
create policy "movements: dueño" on public.movements
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ───────── Fotos de tarjetas (bucket privado) ─────────
-- Cada usuario escribe solo en su carpeta: <user_id>/...
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('card-photos', 'card-photos', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false;

drop policy if exists "card-photos: leer lo mío" on storage.objects;
create policy "card-photos: leer lo mío" on storage.objects
  for select to authenticated
  using (bucket_id = 'card-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "card-photos: subir lo mío" on storage.objects;
create policy "card-photos: subir lo mío" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'card-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "card-photos: cambiar lo mío" on storage.objects;
create policy "card-photos: cambiar lo mío" on storage.objects
  for update to authenticated
  using (bucket_id = 'card-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "card-photos: borrar lo mío" on storage.objects;
create policy "card-photos: borrar lo mío" on storage.objects
  for delete to authenticated
  using (bucket_id = 'card-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ───────── Tiempo real: avisar a los otros dispositivos ─────────
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'cards') then
    alter publication supabase_realtime add table public.cards;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'movements') then
    alter publication supabase_realtime add table public.movements;
  end if;
end $$;

-- ───────── Categorías creadas por la persona ─────────
create table if not exists public.categories (
  id          uuid primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind        text not null check (kind in ('expense', 'income')),
  label       text not null check (char_length(label) between 1 and 40),
  icon        text not null default 'tag',
  tone        smallint not null default 7 check (tone between 0 and 7),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted     boolean not null default false,
  synced_at   timestamptz not null default now()
);

create index if not exists categories_user_synced on public.categories (user_id, synced_at);

drop trigger if exists categories_touch on public.categories;
create trigger categories_touch before insert or update on public.categories
  for each row execute function public.touch_synced_at();

revoke all on public.categories from anon;
grant select, insert, update, delete on public.categories to authenticated;

alter table public.categories enable row level security;
drop policy if exists "categories: dueño" on public.categories;
create policy "categories: dueño" on public.categories
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'categories') then
    alter publication supabase_realtime add table public.categories;
  end if;
end $$;

-- ───────── Suscripciones que se repiten cada mes ─────────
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
