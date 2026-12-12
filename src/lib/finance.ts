import type { Card, Movement, RateKind } from '../data/types';
import { addDays, daysBetween, fromISO, nextOnDay, prevOnDay, toISO } from './dates';

/**
 * Efecto de un movimiento sobre el saldo que muestra la tarjeta.
 * Crédito: el saldo es deuda → las compras la suben, pagos y abonos la bajan.
 * Débito, billetera, efectivo: el saldo es dinero → gastos lo bajan, ingresos lo suben.
 */
export function movementDelta(card: Pick<Card, 'kind'>, m: Pick<Movement, 'kind' | 'amount'>) {
  if (card.kind === 'credit') return m.kind === 'expense' ? m.amount : -m.amount;
  return m.kind === 'expense' || m.kind === 'payment' ? -m.amount : m.amount;
}

/** Saldo actual (en crédito: deuda actual). */
export function currentBalance(card: Card, movements: Movement[]) {
  return movements.reduce((sum, m) => (m.cardId === card.id ? sum + movementDelta(card, m) : sum), card.baseBalance);
}

/** Base que hace que el saldo actual sea `target`, dados los movimientos ya registrados. */
export function baseForTarget(card: Card, movements: Movement[], target: number) {
  return target - (currentBalance(card, movements) - card.baseBalance);
}

/** Tasa en % convertida entre efectiva anual y mes vencido. */
export function convertRate(value: number, from: RateKind): { ea: number; mv: number } {
  const r = value / 100;
  if (from === 'EA') return { ea: value, mv: (Math.pow(1 + r, 1 / 12) - 1) * 100 };
  return { ea: (Math.pow(1 + r, 12) - 1) * 100, mv: value };
}

export interface CreditCycle {
  /** Primer día del ciclo de facturación actual (día siguiente al último corte). */
  start: Date;
  /** Próximo corte (hoy incluido). */
  cut: Date;
  /** Próxima fecha límite de pago (hoy incluida). */
  pay: Date;
  daysToCut: number;
  daysToPay: number;
}

export function creditCycle(cutDay: number, payDay: number, now = new Date()): CreditCycle {
  const cut = nextOnDay(cutDay, now);
  const start = addDays(prevOnDay(cutDay, cut), 1);
  const pay = nextOnDay(payDay, now);
  return { start, cut, pay, daysToCut: daysBetween(now, cut), daysToPay: daysBetween(now, pay) };
}

/** Compras de la tarjeta dentro del ciclo [start, cut]. */
export function cycleSpend(cardId: string, movements: Movement[], start: Date, cut: Date) {
  const a = toISO(start);
  const b = toISO(cut);
  return movements.reduce((s, m) => (m.cardId === cardId && m.kind === 'expense' && m.date >= a && m.date <= b ? s + m.amount : s), 0);
}

export type FeeStatus =
  | { state: 'none' }
  | { state: 'charged'; amount: number }
  | { state: 'waived'; amount: number; spent: number; threshold: number }
  | { state: 'pending'; amount: number; spent: number; threshold: number; missing: number };

/** Estado de la cuota de manejo para el ciclo actual. */
export function feeStatus(card: Card, movements: Movement[], now = new Date()): FeeStatus {
  const { fee } = card;
  if (fee.mode === 'none' || fee.amount <= 0) return { state: 'none' };
  if (fee.mode === 'fixed') return { state: 'charged', amount: fee.amount };

  // Sin fecha de corte (débito, billetera) el ciclo es el mes calendario.
  const cycle = card.credit
    ? creditCycle(card.credit.cutDay, card.credit.payDay, now)
    : { start: new Date(now.getFullYear(), now.getMonth(), 1), cut: new Date(now.getFullYear(), now.getMonth() + 1, 0) };
  const spent = cycleSpend(card.id, movements, cycle.start, cycle.cut);
  if (spent >= fee.threshold) return { state: 'waived', amount: fee.amount, spent, threshold: fee.threshold };
  return { state: 'pending', amount: fee.amount, spent, threshold: fee.threshold, missing: fee.threshold - spent };
}

export interface Reminder {
  cardId: string;
  date: Date;
  days: number;
}

/** Pagos de tarjetas de crédito que caen dentro de su ventana de aviso. */
export function dueReminders(cards: Card[], movements: Movement[], now = new Date()): Reminder[] {
  return cards
    .filter((c) => c.kind === 'credit' && c.credit && c.remindDays > 0 && currentBalance(c, movements) > 0)
    .map((c) => {
      const { pay, daysToPay } = creditCycle(c.credit!.cutDay, c.credit!.payDay, now);
      return { cardId: c.id, date: pay, days: daysToPay, remind: c.remindDays };
    })
    .filter((r) => r.days <= r.remind)
    .map(({ cardId, date, days }) => ({ cardId, date, days }))
    .sort((a, b) => a.days - b.days);
}

/** Ordena por fecha (más reciente primero) y luego por creación. */
export function sortMovements(ms: Movement[]) {
  return [...ms].sort((a, b) => (a.date === b.date ? b.createdAt.localeCompare(a.createdAt) : b.date.localeCompare(a.date)));
}

export const isFuture = (iso: string, now = new Date()) => daysBetween(now, fromISO(iso)) > 0;
