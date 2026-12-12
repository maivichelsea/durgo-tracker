import type { CustomCategory, Movement, Recurring } from '../data/types';
import { SERVICE_ICON_PREFIX } from '../data/categories';
import { dayOfMonth, toISO } from './dates';
import { shiftMonth } from './finance';

/** Fecha (YYYY-MM-DD) del cobro de un mes: el día de la suscripción, o el último del mes si es más corto. */
export function occurrenceDate(day: number, month: string): string {
  const [y, m] = month.split('-').map(Number);
  return toISO(dayOfMonth(y, m - 1, day));
}

/**
 * Id del movimiento de un mes: siempre el mismo para la misma suscripción y mes.
 * Así, si dos dispositivos lo registran a la vez, es el mismo movimiento y no se duplica.
 */
export function occurrenceId(recurringId: string, month: string): string {
  const [y, m] = month.split('-').map(Number);
  const code = (y * 12 + (m - 1)).toString(16).padStart(6, '0').slice(-6);
  return recurringId.slice(0, -6) + code;
}

/** Meses que ya llegaron (hasta hoy) y aún no se han registrado. */
export function pendingMonths(r: Pick<Recurring, 'active' | 'day' | 'throughMonth'>, todayIso: string): string[] {
  if (!r.active) return [];
  const out: string[] = [];
  for (let m = shiftMonth(r.throughMonth, 1); occurrenceDate(r.day, m) <= todayIso && out.length < 120; m = shiftMonth(m, 1)) out.push(m);
  return out;
}

/** ¿La categoría es de suscripción? La de Durgo o una propia con logo de servicio (Netflix, Spotify…). */
export function isSubscriptionCategory(category: string | null, custom: CustomCategory[]): boolean {
  if (!category) return false;
  if (category === 'subscriptions') return true;
  const c = custom.find((x) => x.id === category);
  return !!c && c.kind === 'expense' && c.icon.startsWith(SERVICE_ICON_PREFIX);
}

/** Suscripción a la que pertenece un movimiento (el primero o uno de los generados), si alguna. */
export function recurringOf(m: Pick<Movement, 'id' | 'date'>, list: Recurring[]): Recurring | null {
  const month = m.date.slice(0, 7);
  return list.find((r) => r.firstMovementId === m.id || occurrenceId(r.id, month) === m.id) ?? null;
}

/** Cuánto suman al mes las suscripciones activas. */
export const monthlyTotal = (list: Recurring[]) => list.filter((r) => r.active).reduce((s, r) => s + r.amount, 0);

/** Próxima fecha de cobro (YYYY-MM-DD) desde hoy, o null si está pausada. */
export function nextCharge(r: Pick<Recurring, 'active' | 'day' | 'throughMonth'>, todayIso: string): string | null {
  if (!r.active) return null;
  let m = shiftMonth(r.throughMonth, 1);
  while (occurrenceDate(r.day, m) < todayIso) m = shiftMonth(m, 1);
  return occurrenceDate(r.day, m);
}
