import { describe, expect, it } from 'vitest';
import type { Card, Movement } from '../data/types';
import { baseForTarget, convertRate, creditCycle, currentBalance, dueReminders, feeStatus } from './finance';
import { nextOnDay, prevOnDay, toISO } from './dates';

const card = (over: Partial<Card> = {}): Card => ({
  id: 'c1',
  kind: 'credit',
  name: 'Visa',
  issuer: 'Banco',
  last4: '1234',
  photo: null,
  color: 0,
  baseBalance: 500_000,
  credit: { limit: 3_000_000, cutDay: 15, payDay: 30, rate: 28, rateKind: 'EA' },
  fee: { mode: 'waiver', amount: 35_000, threshold: 1_000_000 },
  remindDays: 3,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  photoPath: null,
  order: 0,
  ...over,
});

const mv = (kind: Movement['kind'], amount: number, date: string): Movement => ({
  id: Math.random().toString(36),
  cardId: 'c1',
  kind,
  amount,
  description: '',
  date,
  createdAt: date,
  updatedAt: date,
});

describe('fechas', () => {
  it('ajusta el día al último del mes', () => {
    expect(toISO(nextOnDay(31, new Date(2027, 1, 10)))).toBe('2027-02-28');
  });
  it('incluye hoy como próximo y excluye hoy como anterior', () => {
    expect(toISO(nextOnDay(15, new Date(2026, 11, 15)))).toBe('2026-12-15');
    expect(toISO(prevOnDay(15, new Date(2026, 11, 15)))).toBe('2026-11-15');
  });
  it('pasa de año', () => {
    expect(toISO(nextOnDay(5, new Date(2026, 11, 20)))).toBe('2027-01-05');
  });
});

describe('saldos', () => {
  it('compras suben la deuda y pagos la bajan', () => {
    const ms = [mv('expense', 200_000, '2026-12-01'), mv('payment', 100_000, '2026-12-02')];
    expect(currentBalance(card(), ms)).toBe(600_000);
  });
  it('en débito los gastos bajan el saldo', () => {
    const ms = [mv('expense', 200_000, '2026-12-01'), mv('income', 50_000, '2026-12-02')];
    expect(currentBalance(card({ kind: 'debit', credit: null }), ms)).toBe(350_000);
  });
  it('recalcula la base para llegar a un saldo dado', () => {
    const c = card();
    const ms = [mv('expense', 200_000, '2026-12-01')];
    expect(baseForTarget(c, ms, 1_000_000)).toBe(800_000);
  });
});

describe('tasas', () => {
  it('convierte E.A. a M.V. y de vuelta', () => {
    const { mv: m } = convertRate(28, 'EA');
    expect(m).toBeCloseTo(2.0785, 3);
    expect(convertRate(m, 'MV').ea).toBeCloseTo(28, 6);
  });
});

describe('ciclo de crédito', () => {
  it('calcula inicio, corte y pago', () => {
    const c = creditCycle(15, 30, new Date(2026, 11, 11));
    expect(toISO(c.start)).toBe('2026-11-16');
    expect(toISO(c.cut)).toBe('2026-12-15');
    expect(toISO(c.pay)).toBe('2026-12-30');
    expect(c.daysToCut).toBe(4);
  });
});

describe('cuota de manejo', () => {
  const now = new Date(2026, 11, 11);
  it('se exonera al llegar al mínimo de compras del ciclo', () => {
    const ms = [mv('expense', 600_000, '2026-11-20'), mv('expense', 400_000, '2026-12-10')];
    expect(feeStatus(card(), ms, now).state).toBe('waived');
  });
  it('no cuenta compras de ciclos anteriores', () => {
    const ms = [mv('expense', 900_000, '2026-11-10'), mv('expense', 300_000, '2026-12-01')];
    const s = feeStatus(card(), ms, now);
    expect(s.state).toBe('pending');
    if (s.state === 'pending') expect(s.missing).toBe(700_000);
  });
});

describe('recordatorios', () => {
  it('avisa dentro de la ventana y solo si hay deuda', () => {
    const c = card({ credit: { limit: 1, cutDay: 1, payDay: 13, rate: null, rateKind: 'EA' } });
    expect(dueReminders([c], [], new Date(2026, 11, 11))).toHaveLength(1);
    expect(dueReminders([{ ...c, baseBalance: 0 }], [], new Date(2026, 11, 11))).toHaveLength(0);
    expect(dueReminders([c], [], new Date(2026, 11, 5))).toHaveLength(0);
  });
});
