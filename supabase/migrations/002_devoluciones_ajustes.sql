-- Durgo · tipos nuevos de movimiento: devolución (refund) y ajuste (adjust).
-- Pégalo en Supabase → SQL Editor → Run. Se puede correr más de una vez.
alter table public.movements drop constraint if exists movements_kind_check;
alter table public.movements add constraint movements_kind_check
  check (kind in ('expense', 'income', 'payment', 'refund', 'adjust'));

-- Solo los ajustes pueden ser negativos (bajan el saldo o la deuda).
alter table public.movements drop constraint if exists movements_amount_check;
alter table public.movements add constraint movements_amount_check
  check (kind = 'adjust' or amount >= 0);
