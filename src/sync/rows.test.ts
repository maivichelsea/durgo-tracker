import { describe, expect, it } from 'vitest';
import type { Card } from '../data/types';
import { cardToRow, newer, rowToCard, shouldApply } from './rows';

const card: Card = {
  id: '6f1c0b9e-0000-4000-8000-000000000001',
  kind: 'credit',
  name: 'Visa',
  issuer: 'Banco',
  last4: '1234',
  photo: 'data:image/jpeg;base64,xx',
  photoPath: 'u/c/1.jpg',
  color: 2,
  baseBalance: 1000.4,
  credit: { limit: 5_000_000, cutDay: 15, payDay: 30, rate: 28, rateKind: 'EA' },
  fee: { mode: 'waiver', amount: 38_000, threshold: 1_000_000 },
  remindDays: 3,
  order: 0,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-02T10:00:00.000Z',
};

describe('filas', () => {
  it('ida y vuelta conserva la tarjeta (con la foto aparte)', () => {
    const back = rowToCard(cardToRow(card), card.photo);
    expect(back).toEqual({ ...card, baseBalance: 1000 });
  });
  it('sin foto local no apunta a una foto remota', () => {
    expect(cardToRow({ ...card, photo: null }).photo_path).toBeNull();
  });
});

describe('conflictos', () => {
  it('compara fechas de Postgres y de JS', () => {
    expect(newer('2026-12-02T10:00:00.000001+00:00', '2026-12-02T09:59:59.999Z')).toBe(true);
    expect(newer('2026-12-02T10:00:00+00:00', '2026-12-02T10:00:00.000Z')).toBe(false);
  });
  it('un cambio local sin subir más reciente gana', () => {
    expect(shouldApply('2026-12-02T10:00:00Z', { updatedAt: '2026-12-02T11:00:00Z', dirty: true }, null)).toBe(false);
    expect(shouldApply('2026-12-02T12:00:00Z', { updatedAt: '2026-12-02T11:00:00Z', dirty: true }, null)).toBe(true);
  });
  it('lo local ya subido siempre acepta lo remoto', () => {
    expect(shouldApply('2026-12-02T10:00:00Z', { updatedAt: '2026-12-02T11:00:00Z', dirty: false }, null)).toBe(true);
  });
  it('un borrado local reciente gana sobre una edición vieja', () => {
    expect(shouldApply('2026-12-02T10:00:00Z', null, '2026-12-02T11:00:00Z')).toBe(false);
    expect(shouldApply('2026-12-02T12:00:00Z', null, '2026-12-02T11:00:00Z')).toBe(true);
  });
});
