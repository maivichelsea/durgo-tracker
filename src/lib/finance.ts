import type { Card, Deferred, Movement, MovementKind, RateKind } from '../data/types';
import { addDays, dayOfMonth, daysBetween, fromISO, nextOnDay, prevOnDay, toISO } from './dates';

/**
 * Efecto de un movimiento sobre el saldo que muestra la tarjeta.
 * Crédito: el saldo es deuda → compras la suben; pagos, abonos y devoluciones la bajan.
 * Débito, billetera, efectivo: el saldo es dinero → gastos y pagos de tarjeta lo bajan; ingresos y devoluciones lo suben.
 * Ajuste: su monto ya trae el signo en el sentido del saldo de la tarjeta.
 */
export function movementDelta(card: Pick<Card, 'kind'>, m: Pick<Movement, 'kind' | 'amount'>) {
  if (m.kind === 'adjust') return m.amount;
  // Transferencia: + entra dinero. En una cuenta sube el saldo; en crédito baja la deuda.
  if (m.kind === 'transfer') return card.kind === 'credit' ? -m.amount : m.amount;
  if (card.kind === 'credit') return m.kind === 'expense' ? m.amount : -m.amount;
  return m.kind === 'expense' || m.kind === 'payment' ? -m.amount : m.amount;
}

/** Saldo actual (en crédito: deuda actual). */
export function currentBalance(card: Card, movements: Movement[]) {
  return movements.reduce((sum, m) => (m.cardId === card.id ? sum + movementDelta(card, m) : sum), card.baseBalance);
}

/**
 * Saldo al final del día `iso` (incluido). La base es el saldo antes de todo movimiento registrado,
 * así que el saldo en una fecha es la base más lo ocurrido hasta ese día.
 */
export function balanceAt(card: Card, movements: Movement[], iso: string) {
  return movements.reduce((sum, m) => (m.cardId === card.id && m.date <= iso ? sum + movementDelta(card, m) : sum), card.baseBalance);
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

/** Compras netas (compras − devoluciones) de la tarjeta dentro del ciclo [start, cut]. */
export function cycleSpend(cardId: string, movements: Movement[], start: Date, cut: Date) {
  const a = toISO(start);
  const b = toISO(cut);
  const net = movements.reduce((s, m) => {
    if (m.cardId !== cardId || m.date < a || m.date > b) return s;
    if (m.kind === 'expense') return s + m.amount;
    if (m.kind === 'refund') return s - m.amount;
    return s;
  }, 0);
  return Math.max(0, net);
}

export type FeeStatus =
  | { state: 'none' }
  | { state: 'charged'; amount: number }
  | { state: 'waived'; amount: number; spent: number; threshold: number }
  | { state: 'pending'; amount: number; spent: number; threshold: number; missing: number };

/** Estado de la cuota de manejo para el ciclo actual. */
export function feeStatus(card: Card, movements: Movement[], now = new Date()): FeeStatus {
  const { fee } = card;
  // Solo las tarjetas de crédito tienen cuota de manejo (datos viejos de débito se ignoran).
  if (card.kind !== 'credit' || card.credit?.type === 'loan' || fee.mode === 'none' || fee.amount <= 0) return { state: 'none' };
  if (fee.mode === 'fixed') return { state: 'charged', amount: fee.amount };

  // Sin fecha de corte (débito, billetera) el ciclo es el mes calendario.
  const cycle = card.credit
    ? creditCycle(card.credit.cutDay, card.credit.payDay, now)
    : { start: new Date(now.getFullYear(), now.getMonth(), 1), cut: new Date(now.getFullYear(), now.getMonth() + 1, 0) };
  const spent = cycleSpend(card.id, movements, cycle.start, cycle.cut);
  if (spent >= fee.threshold) return { state: 'waived', amount: fee.amount, spent, threshold: fee.threshold };
  return { state: 'pending', amount: fee.amount, spent, threshold: fee.threshold, missing: fee.threshold - spent };
}

// ───────────── Pagos de cada extracto ─────────────

/**
 * open: el corte de ese pago aún no llega (el monto es lo que llevas en el ciclo).
 * none: el extracto quedó en cero. pending: por pagar. partial: abonaste una parte.
 * paid: pagado. overdue: pasó la fecha límite sin cubrirlo.
 * unknown: la fecha ya pasó y la tarjeta se registró después de ese corte: Durgo no sabe si se pagó.
 */
export type DueStatus = 'open' | 'none' | 'pending' | 'partial' | 'paid' | 'overdue' | 'unknown';

export interface PaymentDue {
  cardId: string;
  /** Corte del extracto que se paga en `pay`. */
  cut: Date;
  pay: Date;
  /** Saldo al corte (o deuda actual si el corte no ha llegado). */
  statement: number;
  /** Pagos, abonos y devoluciones después del corte. */
  paid: number;
  remaining: number;
  status: DueStatus;
  /** La tarjeta se registró después de ese corte: el saldo al corte es aproximado. */
  estimated: boolean;
  daysToPay: number;
}

/** Pagos, abonos, devoluciones y transferencias que entran a una tarjeta de crédito. */
const reducesDebt = (m: Pick<Movement, 'kind' | 'amount'>) =>
  m.kind === 'payment' || m.kind === 'income' || m.kind === 'refund' || (m.kind === 'transfer' && m.amount > 0);

/** Corte al que corresponde una fecha límite de pago: el último corte antes de ella. */
export const cutForPay = (cutDay: number, pay: Date) => prevOnDay(cutDay, pay);

/** Estado del pago con fecha límite `pay` de una tarjeta de crédito. */
export function paymentDue(card: Card, movements: Movement[], pay: Date, now = new Date()): PaymentDue {
  const c = card.credit!;
  const cut = cutForPay(c.cutDay, pay);
  const todayIso = toISO(now);
  const cutIso = toISO(cut);
  const nextCutIso = toISO(nextOnDay(c.cutDay, addDays(cut, 1)));
  const daysToPay = daysBetween(now, pay);
  const estimated = card.createdAt.slice(0, 10) > cutIso;

  // Pagos que cuentan para este extracto: desde el día siguiente al corte hasta el siguiente corte.
  const paid = movements.reduce(
    (s, m) =>
      m.cardId === card.id && m.date > cutIso && m.date <= nextCutIso && reducesDebt(m) ? s + Math.abs(m.amount) : s,
    0,
  );

  if (cutIso > todayIso) {
    const statement = Math.max(0, currentBalance(card, movements));
    return { cardId: card.id, cut, pay, statement, paid: 0, remaining: statement, status: 'open', estimated, daysToPay };
  }

  let statement = Math.max(0, balanceAt(card, movements, cutIso));
  // Crédito con cuotas: lo que toca pagar en esta fecha son sus cuotas del mes, no toda la deuda.
  if (c.type === 'loan') {
    const plans = livePlans(c.deferred, movements);
    if (plans.length) {
      const month = monthOf(pay);
      const sum = plans.reduce((t, d) => t + (deferredInstallmentAt(d, month) !== null ? d.installment : 0), 0);
      statement = Math.min(sum, Math.max(0, currentBalance(card, movements) + paid));
    }
  }
  if (estimated && daysToPay < 0) {
    return { cardId: card.id, cut, pay, statement, paid, remaining: 0, status: 'unknown', estimated, daysToPay };
  }
  const remaining = Math.max(0, statement - paid);
  let status: DueStatus;
  if (statement <= 0) status = 'none';
  else if (remaining <= 0) status = 'paid';
  else if (daysToPay < 0) status = 'overdue';
  else if (paid > 0) status = 'partial';
  else status = 'pending';
  return { cardId: card.id, cut, pay, statement, paid, remaining, status, estimated, daysToPay };
}

/**
 * Pago a mostrar de cada tarjeta de crédito: el anterior si quedó vencido sin cubrir,
 * si no el próximo (hoy incluido). Ordenado por fecha.
 */
export function upcomingDues(cards: Card[], movements: Movement[], now = new Date()): PaymentDue[] {
  return cards
    .filter((c) => c.kind === 'credit' && c.credit)
    .map((c) => {
      const last = paymentDue(c, movements, prevOnDay(c.credit!.payDay, now), now);
      return last.status === 'overdue' ? last : paymentDue(c, movements, nextOnDay(c.credit!.payDay, now), now);
    })
    .sort((a, b) => a.pay.getTime() - b.pay.getTime());
}

export interface Reminder {
  cardId: string;
  date: Date;
  days: number;
  remaining: number;
}

/** Pagos que caen dentro de su ventana de aviso y que aún falta cubrir. */
export function dueReminders(cards: Card[], movements: Movement[], now = new Date()): Reminder[] {
  return upcomingDues(
    cards.filter((c) => c.remindDays > 0),
    movements,
    now,
  )
    .filter((d) => d.daysToPay <= (cards.find((c) => c.id === d.cardId)?.remindDays ?? 0))
    .filter((d) => d.status === 'pending' || d.status === 'partial' || d.status === 'overdue' || (d.status === 'open' && d.remaining > 0))
    .map((d) => ({ cardId: d.cardId, date: d.pay, days: d.daysToPay, remaining: d.remaining }));
}

// ───────────── Eventos del calendario ─────────────

export type CalendarEvent =
  | { type: 'cut'; date: string; cardId: string }
  | { type: 'pay'; date: string; cardId: string; due: PaymentDue };

/** Cortes y fechas límite de pago de todas las tarjetas de crédito en el mes (y, m). */
export function monthEvents(cards: Card[], movements: Movement[], y: number, m: number, now = new Date()): CalendarEvent[] {
  const out: CalendarEvent[] = [];
  for (const card of cards) {
    if (card.kind !== 'credit' || !card.credit) continue;
    const cut = dayOfMonth(y, m, card.credit.cutDay);
    const pay = dayOfMonth(y, m, card.credit.payDay);
    out.push({ type: 'cut', date: toISO(cut), cardId: card.id });
    out.push({ type: 'pay', date: toISO(pay), cardId: card.id, due: paymentDue(card, movements, pay, now) });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// ───────────── Resúmenes por mes ─────────────

export interface MonthSummary {
  /** YYYY-MM */
  key: string;
  /** Compras y gastos de todas las tarjetas y cuentas. */
  purchases: number;
  refunds: number;
  /** Compras − devoluciones. */
  netPurchases: number;
  /** Pagos y abonos hechos a tarjetas de crédito. */
  payments: number;
  /** Ingresos que entraron a cuentas, billeteras y efectivo. */
  income: number;
  /** Compras netas por tarjeta. */
  byCard: Record<string, number>;
  count: number;
}

const monthKey = (iso: string) => iso.slice(0, 7);

/** Mes (YYYY-MM) desplazado `delta` meses. */
export function shiftMonth(key: string, delta: number) {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function monthSummary(cards: Card[], movements: Movement[], key: string): MonthSummary {
  const kind = new Map(cards.map((c) => [c.id, c.kind]));
  const s: MonthSummary = { key, purchases: 0, refunds: 0, netPurchases: 0, payments: 0, income: 0, byCard: {}, count: 0 };
  for (const m of movements) {
    if (monthKey(m.date) !== key || !kind.has(m.cardId)) continue;
    const ck = kind.get(m.cardId)!;
    s.count++;
    if (m.kind === 'expense') {
      s.purchases += m.amount;
      s.byCard[m.cardId] = (s.byCard[m.cardId] ?? 0) + m.amount;
    } else if (m.kind === 'refund') {
      s.refunds += m.amount;
      s.byCard[m.cardId] = (s.byCard[m.cardId] ?? 0) - m.amount;
    } else if (ck === 'credit' && (m.kind === 'payment' || m.kind === 'income' || (m.kind === 'transfer' && m.amount > 0))) {
      s.payments += Math.abs(m.amount);
    } else if (ck !== 'credit' && m.kind === 'income') {
      s.income += m.amount;
    }
  }
  s.netPurchases = s.purchases - s.refunds;
  return s;
}

/** Deuda total de las tarjetas de crédito al final de cada mes (el mes en curso, a hoy). */
export function debtByMonth(cards: Card[], movements: Movement[], keys: string[], now = new Date()) {
  const credit = cards.filter((c) => c.kind === 'credit');
  const todayIso = toISO(now);
  return keys.map((key) => {
    const [y, m] = key.split('-').map(Number);
    const end = toISO(new Date(y, m, 0));
    const at = end < todayIso ? end : todayIso;
    return { key, debt: credit.reduce((s, c) => s + balanceAt(c, movements, at), 0) };
  });
}

/** Primer mes con datos: el más antiguo entre creación de tarjetas y movimientos. */
export function firstMonth(cards: Card[], movements: Movement[]) {
  let min = toISO(new Date()).slice(0, 7);
  for (const c of cards) if (c.createdAt.slice(0, 7) < min) min = c.createdAt.slice(0, 7);
  for (const m of movements) if (m.date.slice(0, 7) < min) min = m.date.slice(0, 7);
  return min;
}

/** Ordena por fecha (más reciente primero) y luego por creación. */
export function sortMovements(ms: Movement[]) {
  return [...ms].sort((a, b) => (a.date === b.date ? b.createdAt.localeCompare(a.createdAt) : b.date.localeCompare(a.date)));
}

export const isFuture = (iso: string, now = new Date()) => daysBetween(now, fromISO(iso)) > 0;

// ───────────── Etiquetas por tipo ─────────────

/** Tipos que se pueden registrar según la tarjeta, en el orden en que se ofrecen. */
export function kindsFor(card: Pick<Card, 'kind'>): MovementKind[] {
  // En crédito, un "ingreso" es una devolución o reembolso: baja la deuda y descuenta de tus gastos.
  return card.kind === 'credit' ? ['expense', 'refund', 'transfer'] : ['expense', 'income', 'transfer'];
}

/** Nombre del tipo en el formulario: solo Gasto, Ingreso y Transferencia. */
export function typeLabel(kind: MovementKind) {
  if (kind === 'expense') return 'Gasto';
  if (kind === 'income' || kind === 'refund') return 'Ingreso';
  if (kind === 'transfer') return 'Transferencia';
  return kind === 'payment' ? 'Pago' : 'Ajuste';
}

export function kindLabel(card: Pick<Card, 'kind'>, kind: MovementKind) {
  const credit = card.kind === 'credit';
  switch (kind) {
    case 'expense':
      return 'Gasto';
    case 'payment':
      return credit ? 'Pago' : 'Pago de tarjeta';
    case 'income':
      return credit ? 'Abono' : 'Ingreso';
    case 'refund':
      return 'Devolución';
    case 'adjust':
      return 'Ajuste';
    case 'transfer':
      return 'Transferencia';
  }
}

/** ¿Este movimiento suma o resta para quien lo lee? (+ dinero que entra o deuda que baja). */
/** Pago a una tarjeta de crédito: pagos antiguos, abonos y transferencias que entran a ella. */
export function paysCard(card: Pick<Card, 'kind'>, m: Pick<Movement, 'kind' | 'amount'>) {
  return card.kind === 'credit' && (m.kind === 'payment' || m.kind === 'income' || (m.kind === 'transfer' && m.amount > 0));
}

export function isInflow(card: Pick<Card, 'kind'>, m: Pick<Movement, 'kind' | 'amount'>) {
  const d = movementDelta(card, m);
  return card.kind === 'credit' ? d < 0 : d > 0;
}

/**
 * Color del uso del cupo: verde hasta 30 %, amarillo de 31 % a 55 %, rojo por encima de 55 %.
 * Se redondea igual que el porcentaje que se muestra.
 */
export function utilTone(used: number): 'ok' | 'warn' | 'danger' {
  const pct = Math.round(used);
  return pct <= 30 ? 'ok' : pct <= 55 ? 'warn' : 'danger';
}

// ───────────── Diferidos y pago mínimo ─────────────

/** Crédito o préstamo sin tarjeta (Addi, Sistecrédito, Brilla…). Comparte la lógica de deuda de las tarjetas de crédito. */
export const isLoan = (c: Pick<Card, 'kind' | 'credit'>) => c.kind === 'credit' && c.credit?.type === 'loan';

/** Mes (YYYY-MM) de una fecha. */
export const monthOf = (d: Date) => toISO(d).slice(0, 7);
const monthsDiff = (a: string, b: string) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + (Number(b.slice(5, 7)) - Number(a.slice(5, 7)));

/** Número de la cuota (1…total) que se cobra en el pago del mes `month`, o null si ese mes no se cobra. */
export function deferredInstallmentAt(d: Deferred, month: string): number | null {
  const after = monthsDiff(month, d.lastMonth); // cuotas que quedan después de esta
  if (after < 0 || after >= d.total) return null;
  return d.total - after;
}

/** Cuotas que faltan por pagar contando la del mes `month` (0 si ya terminó). */
export function deferredLeft(d: Deferred, month: string): number {
  return Math.min(d.total, Math.max(0, monthsDiff(month, d.lastMonth) + 1));
}

/** Mes de la última cuota si faltan `left` cuotas contando la del pago de `nextPay`. */
export function deferredLastMonth(nextPay: Date, left: number): string {
  return monthOf(new Date(nextPay.getFullYear(), nextPay.getMonth() + Math.max(1, left) - 1, 1));
}

export interface MinimumPayment {
  /** Pago mínimo estimado. */
  amount: number;
  /** Suma de las cuotas de los diferidos de ese mes. */
  deferred: number;
  /** Compras netas del ciclo (a una cuota). */
  purchases: number;
  /** Cuota de manejo del ciclo. */
  fee: number;
  /** Lo que falta para cubrir el mínimo. */
  remaining: number;
  /** Diferidos que se cobran ese mes. */
  items: { deferred: Deferred; number: number }[];
}

/**
 * Pago mínimo del extracto `due`: cuotas de los diferidos de ese mes + compras del ciclo + cuota de manejo.
 * Antes del corte (extracto abierto) siempre se estima con lo que llevas en el ciclo, para verlo crecer con cada compra.
 * Con el extracto ya cortado, solo si hay diferidos ese mes (sin ellos, el mínimo es casi todo el extracto).
 * Es una estimación: el banco puede sumar intereses de compras a cuotas que Durgo no conoce.
 */
export function minimumPayment(card: Card, movements: Movement[], due: PaymentDue): MinimumPayment | null {
  const c = card.credit;
  // Fecha que ya pasó de un extracto anterior al registro de la tarjeta: no hay cómo saberlo.
  if (!c || due.status === 'unknown') return null;
  const loan = c.type === 'loan';
  const open = due.status === 'open' && !loan;
  if (!c.deferred?.length && !open) return null;
  const month = monthOf(due.pay);
  // Planes de compras que ya no existen (se borró la compra) no cuentan.
  const alive = livePlans(c.deferred, movements);
  const planned = new Set(alive.flatMap((d) => (d.movementId ? [d.movementId] : [])));
  const items = alive.flatMap((d) => {
    const number = deferredInstallmentAt(d, month);
    return number === null ? [] : [{ deferred: d, number }];
  });
  if (!items.length && !open) return null;
  const deferred = items.reduce((s, i) => s + i.deferred.installment, 0);

  // Ciclo del extracto: del día siguiente al corte anterior hasta el corte.
  const a = toISO(addDays(prevOnDay(c.cutDay, due.cut), 1));
  const b = toISO(due.cut);
  let purchases = 0;
  let feeRecorded = 0;
  // En los créditos cada compra o desembolso se paga en su plan de cuotas: las compras del ciclo no suman aparte.
  for (const m of movements) {
    if (m.cardId !== card.id || m.date < a || m.date > b) continue;
    if (loan && m.category !== 'fees') continue;
    // Compra a cuotas: entra al mínimo por su cuota, no por el valor completo.
    if (planned.has(m.id)) continue;
    if (m.kind === 'expense') {
      if (m.category === 'fees') feeRecorded += m.amount;
      else purchases += m.amount;
    } else if (m.kind === 'refund') purchases -= m.amount;
  }
  purchases = Math.max(0, purchases);
  // Si la cuota de manejo ya está registrada como movimiento, se usa esa; si no, la configurada en la tarjeta.
  const { fee: cfg } = card;
  const configured = cfg.mode === 'fixed' || (cfg.mode === 'waiver' && purchases < cfg.threshold) ? cfg.amount : 0;
  const fee = feeRecorded || configured;

  const total = deferred + purchases + fee;
  // Nunca más que la deuda al corte (más la cuota de manejo si aún no está registrada).
  // Si la tarjeta se registró después de ese corte, el saldo al corte no se conoce: el tope es la deuda actual.
  const known = due.estimated ? Math.max(due.statement, currentBalance(card, movements) + due.paid) : due.statement;
  const cap = known + (feeRecorded ? 0 : configured);
  const amount = Math.max(0, Math.min(total, cap));
  // Ciclo que aún no empieza (meses más adelante en el calendario) y sin cuotas: nada que estimar.
  if (!items.length && amount <= 0) return null;
  return { amount, deferred, purchases, fee, remaining: Math.max(0, amount - due.paid), items };
}

/**
 * Próximo pago de una tarjeta de crédito cuyo corte aún no llega (hoy incluido):
 * el que se arma con las compras del ciclo actual.
 */
export function openDue(card: Card, movements: Movement[], now = new Date()): PaymentDue | null {
  const c = card.credit;
  if (card.kind !== 'credit' || !c || c.type === 'loan') return null;
  const cut = nextOnDay(c.cutDay, now);
  return paymentDue(card, movements, nextOnDay(c.payDay, addDays(cut, 1)), now);
}

/** Diferidos vigentes: sin los planes cuya compra se borró (si se deshace el borrado, el plan vuelve solo). */
export function livePlans(list: Deferred[] | undefined, movements: Pick<Movement, 'id'>[]): Deferred[] {
  if (!list?.length) return [];
  if (!list.some((d) => d.movementId)) return list;
  const ids = new Set(movements.map((m) => m.id));
  return list.filter((d) => !d.movementId || ids.has(d.movementId));
}

/**
 * Pago en que se cobra la primera cuota de una compra hecha el día `date`:
 * el del extracto que la incluye (corte siguiente → pago siguiente). En créditos sin corte, el siguiente pago después de la compra.
 */
export function firstInstallmentPay(card: Pick<Card, 'credit'>, date: string): Date {
  const c = card.credit!;
  // Crédito sin corte: la primera cuota va en el siguiente pago después de la compra.
  if (c.type === 'loan') return nextOnDay(c.payDay, addDays(fromISO(date), 1));
  const cut = nextOnDay(c.cutDay, fromISO(date));
  return nextOnDay(c.payDay, addDays(cut, 1));
}

/** Plan de cuotas para una compra: la cuota es el valor dividido en partes iguales (sin intereses; se puede ajustar). */
export function purchasePlan(
  card: Pick<Card, 'credit'>,
  m: Pick<Movement, 'id' | 'amount' | 'date' | 'description'>,
  count: number,
  id: string,
): Deferred {
  return {
    id,
    label: m.description.trim() || 'Compra a cuotas',
    installment: Math.round(Math.abs(m.amount) / count),
    total: count,
    lastMonth: deferredLastMonth(firstInstallmentPay(card, m.date), count),
    movementId: m.id,
    price: Math.abs(m.amount),
  };
}
