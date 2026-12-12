import type { Card, CardKind, CreditInfo, HandlingFee, Movement, MovementKind } from '../data/types';

/** Fila de public.cards tal como la guarda Supabase. */
export interface CardRow {
  id: string;
  kind: CardKind;
  name: string;
  issuer: string;
  last4: string;
  photo_path: string | null;
  color: number;
  base_balance: number;
  credit: CreditInfo | null;
  fee: HandlingFee;
  remind_days: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
  deleted: boolean;
  synced_at?: string;
}

export interface MovementRow {
  id: string;
  card_id: string;
  kind: MovementKind;
  amount: number;
  description: string;
  date: string;
  created_at: string;
  updated_at: string;
  deleted: boolean;
  synced_at?: string;
}

export const cardToRow = (c: Card): CardRow => ({
  id: c.id,
  kind: c.kind,
  name: c.name,
  issuer: c.issuer,
  last4: c.last4,
  photo_path: c.photo ? c.photoPath : null,
  color: c.color,
  base_balance: Math.round(c.baseBalance),
  credit: c.credit,
  fee: c.fee,
  remind_days: c.remindDays,
  sort_order: c.order,
  created_at: c.createdAt,
  updated_at: c.updatedAt,
  deleted: false,
});

/** La foto no viene en la fila: se descarga aparte con photo_path. */
export const rowToCard = (r: CardRow, photo: string | null): Card => ({
  id: r.id,
  kind: r.kind,
  name: r.name,
  issuer: r.issuer,
  last4: r.last4,
  photo,
  photoPath: r.photo_path,
  color: r.color,
  baseBalance: Number(r.base_balance),
  credit: r.credit,
  fee: r.fee,
  remindDays: r.remind_days,
  order: r.sort_order,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export const movementToRow = (m: Movement): MovementRow => ({
  id: m.id,
  card_id: m.cardId,
  kind: m.kind,
  amount: Math.round(m.amount),
  description: m.description,
  date: m.date,
  created_at: m.createdAt,
  updated_at: m.updatedAt,
  deleted: false,
});

export const rowToMovement = (r: MovementRow): Movement => ({
  id: r.id,
  cardId: r.card_id,
  kind: r.kind,
  amount: Number(r.amount),
  description: r.description,
  date: r.date,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

/** Compara instantes sin depender del formato (Postgres usa +00:00 y microsegundos; JS usa Z). */
export const newer = (a: string, b: string) => Date.parse(a) > Date.parse(b);

/**
 * ¿Hay que aplicar la fila remota sobre lo local?
 * No, si aquí hay un cambio sin subir (o un borrado) más reciente: ese gana y se sube después.
 */
export function shouldApply(remoteUpdatedAt: string, local: { updatedAt: string; dirty: boolean } | null, tombstoneAt: string | null) {
  if (tombstoneAt && !newer(remoteUpdatedAt, tombstoneAt)) return false;
  if (local?.dirty && !newer(remoteUpdatedAt, local.updatedAt)) return false;
  return true;
}
