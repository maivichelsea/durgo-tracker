import type { IconName } from '../../components/Icon';
import type { Card, CardKind } from '../../data/types';

export const KIND_LABEL: Record<CardKind, string> = {
  credit: 'Crédito',
  debit: 'Débito',
  wallet: 'Billetera digital',
  cash: 'Efectivo',
};

/** Tipo para mostrar junto al nombre: distingue la tarjeta de crédito del crédito sin tarjeta. */
export function kindLabel(card: Pick<Card, 'kind' | 'credit'>): string {
  if (card.kind !== 'credit') return KIND_LABEL[card.kind];
  return card.credit?.type === 'loan' ? 'Crédito' : 'Tarjeta de crédito';
}

export const KIND_ICON: Record<CardKind, IconName> = {
  credit: 'card',
  debit: 'card',
  wallet: 'wallet',
  cash: 'cash',
};

/** Diseños para tarjetas sin foto: tonos profundos y apagados, en la familia cálida de Argumeter. */
export const SKINS = [
  { name: 'Grafito', bg: 'linear-gradient(135deg,#3a3833 0%,#22211e 100%)', fg: '#fff' },
  { name: 'Océano', bg: 'linear-gradient(135deg,#2c5d7c 0%,#173a52 100%)', fg: '#fff' },
  { name: 'Salvia', bg: 'linear-gradient(135deg,#55806a 0%,#2f5240 100%)', fg: '#fff' },
  { name: 'Terracota', bg: 'linear-gradient(135deg,#c06a3a 0%,#8a4220 100%)', fg: '#fff' },
  { name: 'Ciruela', bg: 'linear-gradient(135deg,#7d5a99 0%,#4b3262 100%)', fg: '#fff' },
  { name: 'Rosa', bg: 'linear-gradient(135deg,#c1608f 0%,#86355d 100%)', fg: '#fff' },
  { name: 'Arena', bg: 'linear-gradient(135deg,#efe7da 0%,#d9cbb3 100%)', fg: '#37352f' },
  { name: 'Niebla', bg: 'linear-gradient(135deg,#f4f4f2 0%,#dcdcd8 100%)', fg: '#37352f' },
] as const;

export const skin = (i: number) => SKINS[((i % SKINS.length) + SKINS.length) % SKINS.length];
