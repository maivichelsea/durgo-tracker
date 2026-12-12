/** Fechas locales sin hora (YYYY-MM-DD) para no pelear con zonas horarias. */

export const pad = (n: number) => String(n).padStart(2, '0');

export const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function fromISO(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export const today = () => toISO(new Date());

const daysInMonth = (y: number, m: number) => new Date(y, m + 1, 0).getDate();

/** Día `day` del mes (y, m); si el mes es más corto, el último día (corte el 31 → 30 de abril). */
export function dayOfMonth(y: number, m: number, day: number): Date {
  const yy = y + Math.floor(m / 12);
  const mm = ((m % 12) + 12) % 12;
  return new Date(yy, mm, Math.min(day, daysInMonth(yy, mm)));
}

/** Próxima fecha (hoy incluido) que cae en el día `day` del mes. */
export function nextOnDay(day: number, from: Date): Date {
  const base = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const here = dayOfMonth(base.getFullYear(), base.getMonth(), day);
  return here >= base ? here : dayOfMonth(base.getFullYear(), base.getMonth() + 1, day);
}

/** Última fecha (estrictamente antes de hoy) que cayó en el día `day`. */
export function prevOnDay(day: number, from: Date): Date {
  const base = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const here = dayOfMonth(base.getFullYear(), base.getMonth(), day);
  return here < base ? here : dayOfMonth(base.getFullYear(), base.getMonth() - 1, day);
}

export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

export function daysBetween(a: Date, b: Date) {
  const ua = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const ub = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((ub - ua) / 86_400_000);
}

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MONTHS_LONG = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

/** 15 dic */
export const shortDate = (d: Date) => `${d.getDate()} ${MONTHS[d.getMonth()]}`;

/** diciembre 2026 */
export const monthLabel = (d: Date) => `${MONTHS_LONG[d.getMonth()]} ${d.getFullYear()}`;

/** Hoy · Ayer · lunes 8 dic */
export function dayLabel(iso: string, now = new Date()) {
  const d = fromISO(iso);
  const diff = daysBetween(d, now);
  if (diff === 0) return 'Hoy';
  if (diff === 1) return 'Ayer';
  const label = `${WEEKDAYS[d.getDay()]} ${shortDate(d)}`;
  return d.getFullYear() === now.getFullYear() ? label : `${label} ${d.getFullYear()}`;
}

/** "hoy", "mañana", "en 5 días", "hace 2 días" */
export function inDays(n: number) {
  if (n === 0) return 'hoy';
  if (n === 1) return 'mañana';
  if (n > 1) return `en ${n} días`;
  if (n === -1) return 'ayer';
  return `hace ${-n} días`;
}
