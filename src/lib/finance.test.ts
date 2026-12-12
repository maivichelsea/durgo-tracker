import { describe, expect, it } from 'vitest';
import type { Card, Movement } from '../data/types';
import {
  balanceAt,
  baseForTarget,
  convertRate,
  creditCycle,
  currentBalance,
  debtByMonth,
  dueReminders,
  feeStatus,
  monthSummary,
  isInflow,
  kindsFor,
  paymentDue,
  shiftMonth,
  upcomingDues,
} from './finance';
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
  category: null,
  linkId: null,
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
    const c = card({ credit: { limit: 1, cutDay: 1, payDay: 13, rate: null, rateKind: 'EA' }, createdAt: '2026-12-01T12:00:00Z' });
    expect(dueReminders([c], [], new Date(2026, 11, 11))).toHaveLength(1);
    expect(dueReminders([{ ...c, baseBalance: 0 }], [], new Date(2026, 11, 11))).toHaveLength(0);
    expect(dueReminders([c], [], new Date(2026, 11, 5))).toHaveLength(0);
  });
});

describe('devoluciones y ajustes', () => {
  it('una devolución baja la deuda y sube el saldo de una cuenta', () => {
    expect(currentBalance(card(), [mv('refund', 100_000, '2026-12-01')])).toBe(400_000);
    expect(currentBalance(card({ kind: 'debit', credit: null }), [mv('refund', 100_000, '2026-12-01')])).toBe(600_000);
  });
  it('un ajuste lleva su signo', () => {
    expect(currentBalance(card(), [mv('adjust', -50_000, '2026-12-01')])).toBe(450_000);
    expect(currentBalance(card({ kind: 'debit', credit: null }), [mv('adjust', 20_000, '2026-12-01')])).toBe(520_000);
  });
  it('en una cuenta, pagar una tarjeta baja el saldo pero no es gasto del mes', () => {
    const debit = card({ id: 'd1', kind: 'debit', credit: null });
    const pay = { ...mv('payment', 300_000, '2026-12-03'), cardId: 'd1' };
    expect(currentBalance(debit, [pay])).toBe(200_000);
    expect(monthSummary([debit], [pay], '2026-12').netPurchases).toBe(0);
  });
  it('la cuota de manejo cuenta compras netas', () => {
    const ms = [mv('expense', 1_200_000, '2026-12-01'), mv('refund', 300_000, '2026-12-05')];
    expect(feeStatus(card(), ms, new Date(2026, 11, 11)).state).toBe('pending');
  });
});

describe('transferencias', () => {
  const debit = card({ id: 'd1', kind: 'debit', credit: null });
  const leg = (cardId: string, amount: number, date = '2026-12-03') => ({ ...mv('transfer', amount, date), cardId, linkId: 'L1' });

  it('pagar la tarjeta desde una cuenta baja el saldo y la deuda, sin ser gasto ni ingreso', () => {
    const ms = [leg('d1', -300_000), leg('c1', 300_000)];
    expect(currentBalance(debit, ms)).toBe(200_000);
    expect(currentBalance(card(), ms)).toBe(200_000);
    const sum = monthSummary([card(), debit], ms, '2026-12');
    expect(sum.netPurchases).toBe(0);
    expect(sum.income).toBe(0);
    expect(sum.payments).toBe(300_000);
  });
  it('un avance (sale de la tarjeta de crédito) sube la deuda', () => {
    expect(currentBalance(card(), [leg('c1', -100_000)])).toBe(600_000);
    expect(isInflow(card(), leg('c1', -100_000))).toBe(false);
  });
  it('la transferencia a la tarjeta cubre el extracto', () => {
    const c = card({ baseBalance: 0 });
    const ms = [mv('expense', 800_000, '2026-11-02'), leg('c1', 800_000, '2026-11-25')];
    expect(paymentDue(c, ms, new Date(2026, 10, 30), new Date(2026, 10, 26)).status).toBe('paid');
  });
  it('solo se ofrecen gasto, ingreso y transferencia', () => {
    expect(kindsFor(debit)).toEqual(['expense', 'income', 'transfer']);
    expect(kindsFor(card())).toEqual(['expense', 'refund', 'transfer']);
  });
});

describe('saldo en una fecha', () => {
  it('suma solo lo ocurrido hasta ese día', () => {
    const ms = [mv('expense', 200_000, '2026-11-10'), mv('expense', 300_000, '2026-12-10')];
    expect(balanceAt(card(), ms, '2026-11-30')).toBe(700_000);
    expect(balanceAt(card(), ms, '2026-12-31')).toBe(1_000_000);
  });
});

describe('estado del pago de un extracto', () => {
  // corte 15, pago 30. Extracto del corte del 15 nov, pago el 30 nov.
  const c = card({ baseBalance: 0, createdAt: '2026-01-01T00:00:00Z' });
  const pay = new Date(2026, 10, 30);
  const base = [mv('expense', 800_000, '2026-11-02')];

  it('pendiente antes de la fecha límite', () => {
    const d = paymentDue(c, base, pay, new Date(2026, 10, 20));
    expect(d.status).toBe('pending');
    expect(d.statement).toBe(800_000);
  });
  it('compras después del corte no entran al extracto', () => {
    const d = paymentDue(c, [...base, mv('expense', 500_000, '2026-11-18')], pay, new Date(2026, 10, 20));
    expect(d.statement).toBe(800_000);
  });
  it('abonado y pagado', () => {
    expect(paymentDue(c, [...base, mv('payment', 300_000, '2026-11-25')], pay, new Date(2026, 10, 26)).status).toBe('partial');
    expect(paymentDue(c, [...base, mv('payment', 800_000, '2026-11-25')], pay, new Date(2026, 10, 26)).status).toBe('paid');
  });
  it('vencido si pasó la fecha sin cubrirlo', () => {
    expect(paymentDue(c, base, pay, new Date(2026, 11, 2)).status).toBe('overdue');
  });
  it('ciclo abierto cuando el corte aún no llega', () => {
    const d = paymentDue(c, base, new Date(2026, 11, 30), new Date(2026, 11, 11));
    expect(d.status).toBe('open');
  });
  it('el tablero muestra el pago vencido antes que el próximo', () => {
    const [d] = upcomingDues([c], base, new Date(2026, 11, 2));
    expect(toISO(d.pay)).toBe('2026-11-30');
    expect(d.status).toBe('overdue');
  });
  it('no marca vencido un extracto de antes de registrar la tarjeta', () => {
    const late = card({ baseBalance: 900_000, createdAt: '2026-12-10T00:00:00Z' });
    expect(paymentDue(late, [], pay, new Date(2026, 11, 11)).status).toBe('unknown');
    expect(upcomingDues([late], [], new Date(2026, 11, 11))[0].status).toBe('open');
  });
  it('no recuerda un pago ya hecho', () => {
    const paidOff = [...base, mv('payment', 800_000, '2026-11-20')];
    expect(dueReminders([c], paidOff, new Date(2026, 10, 28))).toHaveLength(0);
    expect(dueReminders([c], base, new Date(2026, 10, 28))).toHaveLength(1);
  });
});

describe('resumen del mes', () => {
  it('separa compras, devoluciones, pagos e ingresos', () => {
    const debit = card({ id: 'd1', kind: 'debit', credit: null });
    const ms = [
      mv('expense', 500_000, '2026-12-01'),
      mv('refund', 100_000, '2026-12-02'),
      mv('payment', 200_000, '2026-12-03'),
      { ...mv('income', 4_000_000, '2026-12-01'), cardId: 'd1' },
      { ...mv('expense', 50_000, '2026-12-04'), cardId: 'd1' },
      mv('expense', 999_000, '2026-11-30'),
    ];
    const s = monthSummary([card(), debit], ms, '2026-12');
    expect(s).toMatchObject({ purchases: 550_000, refunds: 100_000, netPurchases: 450_000, payments: 200_000, income: 4_000_000 });
    expect(s.byCard).toEqual({ c1: 400_000, d1: 50_000 });
  });
  it('deuda al cierre de cada mes', () => {
    const ms = [mv('expense', 200_000, '2026-11-10'), mv('payment', 100_000, '2026-12-05')];
    const r = debtByMonth([card()], ms, ['2026-10', '2026-11', '2026-12'], new Date(2026, 11, 11));
    expect(r.map((x) => x.debt)).toEqual([500_000, 700_000, 600_000]);
  });
  it('mueve meses entre años', () => {
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
  });
});

import { utilTone } from './finance';
describe('color del uso del cupo', () => {
  it('verde hasta 30 %, amarillo hasta 55 %, rojo después', () => {
    expect([0, 30, 30.4, 30.6, 31, 55, 55.4, 56, 100].map(utilTone)).toEqual(['ok', 'ok', 'ok', 'warn', 'warn', 'warn', 'warn', 'danger', 'danger']);
  });
});
