const fmt = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });
const plain = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });

/** $ 1.250.000 */
export const cop = (n: number) => fmt.format(Math.round(n)).replace(/ /g, ' ');

/** $1,2 M · $850 mil: para espacios pequeños. */
export function copShort(n: number) {
  const a = Math.abs(n);
  const sign = n < 0 ? '−' : '';
  if (a >= 1_000_000) return `${sign}$${(a / 1_000_000).toLocaleString('es-CO', { maximumFractionDigits: 1 })} M`;
  if (a >= 10_000) return `${sign}$${Math.round(a / 1000).toLocaleString('es-CO')} mil`;
  return `${sign}$${plain.format(a)}`;
}

/** Texto del campo con separadores de miles mientras se escribe. */
export const formatInput = (n: number | null) => (n === null || Number.isNaN(n) ? '' : plain.format(n));

/** "1.250.000" → 1250000. Solo dígitos: los pesos no llevan decimales. */
export function parseInput(s: string): number | null {
  const digits = s.replace(/\D/g, '');
  return digits ? Number(digits) : null;
}
