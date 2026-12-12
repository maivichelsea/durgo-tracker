import type { Card } from './types';
import type { IconName } from '../components/Icon';

/**
 * Entidades de crédito sin tarjeta. No hay logos oficiales en la librería de íconos:
 * cada marca lleva una insignia con su inicial y un color parecido al suyo; los tipos genéricos, un ícono.
 */
export interface Lender {
  id: string;
  name: string;
  keywords: string[];
  badge?: { text: string; bg: string; fg?: string };
  icon?: IconName;
}

export const LENDERS: Lender[] = [
  { id: 'addi', name: 'Addi', keywords: ['addi'], badge: { text: 'A', bg: '#2a45e8' } },
  { id: 'sistecredito', name: 'Sistecrédito', keywords: ['sistecredito', 'sistecrédito'], badge: { text: 'S', bg: '#0a8f6a' } },
  { id: 'brilla', name: 'Brilla', keywords: ['brilla'], badge: { text: 'B', bg: '#f6b400', fg: '#1c1c1c' } },
  { id: 'solventa', name: 'Solventa', keywords: ['solventa'], badge: { text: 'S', bg: '#6d2bd9' } },
  { id: 'rotativo', name: 'Crédito rotativo', keywords: ['rotativo'], icon: 'refresh' },
  { id: 'nomina', name: 'Adelanto de nómina', keywords: ['nómina', 'nomina', 'adelanto'], icon: 'briefcase' },
];

/** Ícono para un crédito sin marca reconocida. */
export const GENERIC_LENDER: Lender = { id: 'loan', name: 'Crédito', keywords: [], icon: 'cash' };

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Entidad de un crédito por su nombre o entidad; si no se reconoce, el ícono genérico. */
export function lenderFor(card: Pick<Card, 'name' | 'issuer'>): Lender {
  const text = norm(`${card.name} ${card.issuer}`);
  return LENDERS.find((l) => l.keywords.some((k) => text.includes(norm(k)))) ?? GENERIC_LENDER;
}

export const lenderByName = (name: string) => LENDERS.find((l) => l.name === name) ?? GENERIC_LENDER;
