-- Durgo · tipos de movimiento, categorías y transferencias (incluye también los cambios de 002).
-- Pégalo en Supabase → SQL Editor → Run. Se puede correr más de una vez.

-- Tipos de movimiento: devolución (refund), ajuste (adjust) y transferencia (transfer).
alter table public.movements drop constraint if exists movements_kind_check;
alter table public.movements add constraint movements_kind_check
  check (kind in ('expense', 'income', 'payment', 'refund', 'adjust', 'transfer'));

-- Solo ajustes y transferencias llevan signo (− sale, + entra).
alter table public.movements drop constraint if exists movements_amount_check;
alter table public.movements add constraint movements_amount_check
  check (kind in ('adjust', 'transfer') or amount >= 0);

-- Categoría del movimiento (comida, mercado, salario…). Vacía en los movimientos que ya tenías.
alter table public.movements add column if not exists category text;

-- Une las partes de una transferencia (origen, destino y comisión del cajero).
alter table public.movements add column if not exists link_id uuid;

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
