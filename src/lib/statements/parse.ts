/**
 * Lectura de extractos bancarios a partir de su texto (renglón por renglón).
 * Es un lector general: busca renglones que empiezan con una fecha y tienen un valor en pesos.
 * Cada banco organiza su extracto distinto, así que todo pasa por una revisión antes de guardarse.
 */

export interface StatementRow {
  /** Posición en el extracto (para mantener el orden). */
  index: number;
  date: string; // YYYY-MM-DD
  description: string;
  /** Valor positivo; el sentido lo da `direction`. */
  amount: number;
  /** out: sale dinero / sube la deuda. in: entra dinero / baja la deuda. */
  direction: 'out' | 'in';
  /** Renglón original, para revisar. */
  raw: string;
  /** Compra a cuotas ("3/12" en el extracto): cuota actual y total. */
  installments?: { current: number; total: number };
}

const MONTHS: Record<string, number> = {
  ene: 1, jan: 1, feb: 2, mar: 3, abr: 4, apr: 4, may: 5, jun: 6, jul: 7, ago: 8, aug: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12, dec: 12,
};

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

/** Renglones que no son movimientos (totales, saldos, encabezados). */
const SKIP = /\b(saldo anterior|saldo actual|saldo final|saldo inicial|saldo total|nuevo saldo|total|pago minimo|pago total|cupo|fecha limite|fecha de corte|periodo|resumen|tasa)\b/;

/** Palabras que indican que el dinero entra (o que baja la deuda de una tarjeta). */
const INFLOW =
  /\b(abono|pago recibido|su pago|pago tarjeta|pago tc|pago pse recibido|consignacion|deposito|recibida|recibido|transferencia de|transf de|nomina|salario|devolucion|reverso|reversion|anulacion|reembolso|intereses ganados|rendimientos|cashback)\b/;

// ───────── Fechas ─────────

const DATE_PATTERNS: { re: RegExp; read: (m: RegExpMatchArray) => { d: number; m: number; y?: number } }[] = [
  // 2026-11-15
  { re: /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/, read: (m) => ({ y: +m[1], m: +m[2], d: +m[3] }) },
  // 15/11/2026, 15-11-26
  { re: /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/, read: (m) => ({ d: +m[1], m: +m[2], y: +m[3] }) },
  // 15 NOV 2026, 15/NOV/26, 15-nov
  {
    re: /^(\d{1,2})[\s/.-]*([a-z]{3})[a-z]*\.?(?:[\s/.-]*(\d{2,4}))?\b/,
    read: (m) => ({ d: +m[1], m: MONTHS[m[2]] ?? 0, y: m[3] ? +m[3] : undefined }),
  },
  // NOV 15 2026
  { re: /^([a-z]{3})[a-z]*\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?\b/, read: (m) => ({ m: MONTHS[m[1]] ?? 0, d: +m[2], y: m[3] ? +m[3] : undefined }) },
  // 15/11 (sin año)
  { re: /^(\d{1,2})[/.-](\d{1,2})\b(?![/.-]\d)/, read: (m) => ({ d: +m[1], m: +m[2] }) },
];

/** Fecha al inicio del texto; devuelve la fecha y cuántos caracteres ocupó. */
export function readDate(text: string, fallbackYear: number): { iso: string; length: number } | null {
  const t = norm(text);
  for (const p of DATE_PATTERNS) {
    const m = t.match(p.re);
    if (!m) continue;
    const { d, m: mo, y } = p.read(m);
    let year = y ?? fallbackYear;
    if (year < 100) year += 2000;
    if (!mo || mo > 12 || d < 1 || d > 31 || year < 2000 || year > 2100) continue;
    const date = new Date(year, mo - 1, d);
    if (date.getMonth() !== mo - 1) continue;
    const iso = `${year}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    return { iso, length: m[0].length };
  }
  return null;
}

// ───────── Valores ─────────

/**
 * Valores en pesos: "$ 1.234.567,89", "1,234,567.89", "45.900", "-12.000", "12.000 CR", "(12.000)".
 * Se ignoran porcentajes, cuotas ("1/36") y números sin separadores de miles de menos de 4 cifras.
 */
const MONEY = /(\(?-?\s?\$?\s?)(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\d{4,}(?:[.,]\d{1,2})?)(\)?)(\s?(?:-|cr\b|db\b))?(?!\s?%|\/\d)/gi;

export function parseAmount(token: string): number | null {
  const t = token.replace(/[^\d.,]/g, '');
  if (!t) return null;
  const lastSep = Math.max(t.lastIndexOf('.'), t.lastIndexOf(','));
  let intPart = t;
  let dec = '';
  // El último separador seguido de 1 o 2 cifras es el decimal; los demás son de miles.
  if (lastSep >= 0 && t.length - lastSep - 1 <= 2) {
    intPart = t.slice(0, lastSep);
    dec = t.slice(lastSep + 1);
  }
  const n = Number(intPart.replace(/[.,]/g, '') + (dec ? `.${dec}` : ''));
  return Number.isFinite(n) ? Math.round(n) : null;
}

interface MoneyHit {
  value: number;
  negative: boolean;
  start: number;
}

function moneyIn(text: string): MoneyHit[] {
  const out: MoneyHit[] = [];
  for (const m of text.matchAll(MONEY)) {
    const value = parseAmount(m[2]);
    if (value === null || value === 0) continue;
    const pre = m[1] ?? '';
    const post = `${m[3] ?? ''}${m[4] ?? ''}`.toLowerCase();
    const negative = pre.includes('-') || (pre.includes('(') && post.includes(')')) || /-|cr/.test(post);
    out.push({ value, negative, start: m.index ?? 0 });
  }
  return out;
}

// ───────── Extracto ─────────

/** Año más probable del extracto (el que más se repite en fechas completas), para fechas sin año. */
export function guessYear(lines: string[], now = new Date()): number {
  const count = new Map<number, number>();
  for (const l of lines) for (const m of l.matchAll(/\b(20\d{2})\b/g)) count.set(+m[1], (count.get(+m[1]) ?? 0) + 1);
  const best = [...count.entries()].filter(([y]) => y <= now.getFullYear() + 1).sort((a, b) => b[1] - a[1])[0];
  return best?.[0] ?? now.getFullYear();
}

/**
 * Movimientos del extracto.
 * - Renglones que empiezan con fecha (a veces con dos fechas: transacción y aplicación; se usa la primera).
 * - Valor: el primero en pesos después de la descripción (en tarjetas, los siguientes suelen ser saldo o cuotas).
 * - Sentido: el signo negativo (o CR / paréntesis) significa cosas opuestas según la cuenta:
 *   en tarjeta de crédito es un pago o abono (baja la deuda); en una cuenta es dinero que sale.
 *   Sin signo, palabras como "abono", "pago", "nómina" o "devolución" indican que entra.
 */
export function parseStatement(lines: string[], opts: { credit: boolean; now?: Date }): StatementRow[] {
  const year = guessYear(lines, opts.now);
  const rows: StatementRow[] = [];
  lines.forEach((rawLine, index) => {
    const line = rawLine.replace(/\s+/g, ' ').trim();
    if (line.length < 8) return;
    const first = readDate(line, year);
    if (!first) return;
    let rest = line.slice(first.length).trim();
    // Segunda fecha (aplicación / valor): se salta.
    const second = readDate(rest, year);
    if (second) rest = rest.slice(second.length).trim();
    // Código o número de autorización al inicio (p. ej. "000123").
    rest = rest.replace(/^\d{3,8}\s+(?=[a-záéíóúñ])/i, '');

    const hits = moneyIn(rest);
    if (!hits.length) return;
    const hit = hits[0];
    // Sin la cuota ("3/12") que algunos bancos ponen junto a la descripción.
    const description = rest.slice(0, hit.start).replace(/[$\s|-]+$/g, '').replace(/\s+\d{1,2}\/\d{1,2}$/, '').trim();
    const nd = norm(description);
    if (!description || description.length < 2 || SKIP.test(nd)) return;

    // Cuotas "n/M" (p. ej. 3/12) en el renglón: la compra se paga en M cuotas.
    const q = rest.match(/(?:^|\s)(\d{1,2})\s?\/\s?(\d{1,2})(?=\s|$)/);
    const current = q ? Number(q[1]) : 0;
    const total = q ? Number(q[2]) : 0;
    const installments = total > 1 && total <= 72 && current >= 1 && current <= total ? { current, total } : undefined;

    const inflow = opts.credit ? hit.negative || INFLOW.test(nd) : !hit.negative && INFLOW.test(nd);
    rows.push({
      index,
      date: first.iso,
      description: tidy(description),
      amount: hit.value,
      direction: inflow ? 'in' : 'out',
      raw: line,
      ...(opts.credit && !inflow && installments ? { installments } : {}),
    });
  });
  return rows;
}

/** "COMPRA EN EXITO CALLE 80" → "Compra en Exito Calle 80". */
export function tidy(s: string): string {
  const clean = s.replace(/\s{2,}/g, ' ').replace(/^[*\-–\s]+/, '').trim();
  if (clean !== clean.toUpperCase()) return clean.slice(0, 80);
  return clean
    .toLowerCase()
    .replace(/(^|[\s(/])([a-záéíóúñ])/g, (_, p, c) => p + c.toUpperCase())
    .slice(0, 80);
}

/** Posibles duplicados: mismo día, mismo valor, en la misma cuenta. */
export function isDuplicate(row: Pick<StatementRow, 'date' | 'amount'>, existing: { date: string; amount: number }[]) {
  return existing.some((m) => m.date === row.date && Math.abs(m.amount) === row.amount);
}
