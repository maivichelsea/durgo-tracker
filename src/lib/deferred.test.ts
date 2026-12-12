import { describe, expect, it } from 'vitest';
import type { Card, Deferred, Movement } from '../data/types';
import { deferredInstallmentAt, deferredLastMonth, deferredLeft, firstInstallmentPay, isLoan, livePlans, minimumPayment, openDue, paymentDue, purchasePlan } from './finance';

const rediferido: Deferred = { id: 'd1', label: 'Rediferido', installment: 150_000, total: 24, lastMonth: '2028-05' };

const card = (deferred: Deferred[] = [rediferido], fee: Card['fee'] = { mode: 'fixed', amount: 30_000, threshold: 0 }): Card => ({
  id: 'c1',
  kind: 'credit',
  name: 'Visa',
  issuer: '',
  last4: '',
  photo: null,
  color: 0,
  baseBalance: 2_400_000,
  credit: { limit: 5_000_000, cutDay: 15, payDay: 30, rate: 28, rateKind: 'EA', deferred },
  fee,
  remindDays: 0,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  photoPath: null,
  order: 0,
});

const mv = (kind: Movement['kind'], amount: number, date: string, category: string | null = null): Movement => ({
  id: Math.random().toString(36),
  cardId: 'c1',
  kind,
  amount,
  description: '',
  category,
  linkId: null,
  date,
  createdAt: date,
  updatedAt: date,
});

describe('cuotas de un diferido', () => {
  it('sabe qué cuota se cobra cada mes y cuándo termina', () => {
    expect(deferredInstallmentAt(rediferido, '2026-12')).toBe(7);
    expect(deferredInstallmentAt(rediferido, '2028-05')).toBe(24);
    expect(deferredInstallmentAt(rediferido, '2028-06')).toBeNull();
    expect(deferredInstallmentAt(rediferido, '2026-06')).toBe(1);
    expect(deferredInstallmentAt(rediferido, '2026-05')).toBeNull();
    expect(deferredLeft(rediferido, '2026-12')).toBe(18);
    expect(deferredLeft(rediferido, '2028-06')).toBe(0);
  });
  it('calcula el último mes a partir de las cuotas que faltan', () => {
    expect(deferredLastMonth(new Date(2026, 11, 30), 18)).toBe('2028-05');
    expect(deferredLastMonth(new Date(2026, 11, 30), 1)).toBe('2026-12');
  });
});

describe('pago mínimo', () => {
  const now = new Date(2026, 11, 20);
  const movements = [mv('expense', 200_000, '2026-11-20'), mv('refund', 20_000, '2026-12-01'), mv('expense', 90_000, '2026-12-17')];
  const pay = new Date(2026, 11, 30);

  it('suma cuotas de diferidos + compras del ciclo + cuota de manejo', () => {
    const due = paymentDue(card(), movements, pay, now);
    const min = minimumPayment(card(), movements, due)!;
    expect(due.statement).toBe(2_580_000);
    expect(min).toMatchObject({ deferred: 150_000, purchases: 180_000, fee: 30_000, amount: 360_000, remaining: 360_000 });
  });

  it('descuenta lo pagado después del corte', () => {
    const ms = [...movements, mv('transfer', 100_000, '2026-12-18')];
    const min = minimumPayment(card(), ms, paymentDue(card(), ms, pay, now))!;
    expect(min.remaining).toBe(260_000);
  });

  it('usa la cuota de manejo registrada en vez de la configurada', () => {
    const ms = [...movements, mv('expense', 32_000, '2026-12-15', 'fees')];
    const min = minimumPayment(card(), ms, paymentDue(card(), ms, pay, now))!;
    expect(min).toMatchObject({ fee: 32_000, purchases: 180_000, amount: 362_000 });
  });

  it('sin diferidos activos no calcula mínimo', () => {
    expect(minimumPayment(card([]), movements, paymentDue(card([]), movements, pay, now))).toBeNull();
    const done = { ...rediferido, lastMonth: '2026-11' };
    expect(minimumPayment(card([done]), movements, paymentDue(card([done]), movements, pay, now))).toBeNull();
  });

  it('nunca supera la deuda al corte', () => {
    const small = { ...card(), baseBalance: 0 };
    const min = minimumPayment(small, movements, paymentDue(small, movements, pay, now))!;
    expect(min.amount).toBe(180_000 + 30_000);
  });
});

describe('créditos sin tarjeta (Addi, Sistecrédito…)', () => {
  // Sin corte: el ciclo va de un pago al siguiente (cutDay = payDay).
  const addi = (deferred: Deferred[]): Card => ({
    ...card(deferred, { mode: 'none', amount: 0, threshold: 0 }),
    baseBalance: 0,
    credit: { limit: 0, cutDay: 5, payDay: 5, rate: null, rateKind: 'EA', type: 'loan', deferred },
  });
  const compra: Deferred = { id: 'a1', label: 'Celular', installment: 120_000, total: 6, lastMonth: '2027-03' };
  const ms = [mv('expense', 720_000, '2026-10-10')];

  it('se reconoce como crédito', () => {
    expect(isLoan(addi([compra]))).toBe(true);
    expect(isLoan(card())).toBe(false);
  });

  it('la cuota del mes es solo la suma de sus cuotas, no las compras', () => {
    const now = new Date(2026, 11, 1);
    const due = paymentDue(addi([compra]), ms, new Date(2026, 11, 5), now);
    const min = minimumPayment(addi([compra]), ms, due)!;
    expect(min).toMatchObject({ deferred: 120_000, purchases: 0, amount: 120_000, remaining: 120_000 });
    expect(deferredInstallmentAt(compra, '2026-12')).toBe(3);
  });

  it('el abono del mes cubre la cuota', () => {
    const now = new Date(2026, 11, 3);
    const paid = [...ms, mv('transfer', 120_000, '2026-12-02')];
    const min = minimumPayment(addi([compra]), paid, paymentDue(addi([compra]), paid, new Date(2026, 11, 5), now))!;
    expect(min.remaining).toBe(0);
  });
});

describe('compras a cuotas', () => {
  const now = new Date(2026, 11, 20);
  const pay = new Date(2026, 11, 30);
  const compra = { ...mv('expense', 360_000, '2026-12-02'), id: 'm-celular', description: 'Celular' };

  it('la primera cuota va en el pago del extracto que incluye la compra', () => {
    expect(firstInstallmentPay(card(), '2026-12-02').getMonth()).toBe(11); // corte 15 dic → pago 30 dic
    expect(firstInstallmentPay(card(), '2026-12-16').getMonth()).toBe(0); // después del corte → pago 30 ene
  });

  it('arma el plan dividiendo el valor', () => {
    expect(purchasePlan(card(), compra, 12, 'p1')).toMatchObject({ installment: 30_000, total: 12, lastMonth: '2027-11', movementId: 'm-celular', price: 360_000 });
  });

  it('en el mínimo entra la cuota, no la compra completa', () => {
    const c = card([purchasePlan(card(), compra, 12, 'p1')], { mode: 'none', amount: 0, threshold: 0 });
    const ms = [compra, mv('expense', 50_000, '2026-12-05')];
    const min = minimumPayment(c, ms, paymentDue(c, ms, pay, now))!;
    expect(min).toMatchObject({ deferred: 30_000, purchases: 50_000, amount: 80_000 });
  });

  it('si se borra la compra, su plan deja de contar', () => {
    const c = card([purchasePlan(card(), compra, 12, 'p1')]);
    expect(livePlans(c.credit!.deferred, [])).toEqual([]);
    expect(livePlans(c.credit!.deferred, [compra])).toHaveLength(1);
  });
});

describe('primera cuota en un crédito sin corte', () => {
  it('va en el siguiente pago después de la compra', () => {
    const addi = { credit: { limit: 0, cutDay: 5, payDay: 5, rate: null, rateKind: 'EA' as const, type: 'loan' as const } };
    expect(firstInstallmentPay(addi, '2026-12-12').toDateString()).toBe(new Date(2027, 0, 5).toDateString());
    expect(firstInstallmentPay(addi, '2026-12-05').toDateString()).toBe(new Date(2027, 0, 5).toDateString());
    expect(firstInstallmentPay(addi, '2026-12-04').toDateString()).toBe(new Date(2026, 11, 5).toDateString());
  });
});

describe('pago de un crédito con cuotas', () => {
  const addi: Card = {
    ...card([], { mode: 'none', amount: 0, threshold: 0 }),
    baseBalance: 0,
    createdAt: '2026-12-01T00:00:00Z',
    credit: { limit: 2_000_000, cutDay: 5, payDay: 5, rate: null, rateKind: 'EA', type: 'loan' },
  };
  const compra = { ...mv('expense', 600_000, '2026-12-12'), id: 'm1', description: 'Celular' };
  const withPlan = { ...addi, credit: { ...addi.credit!, deferred: [purchasePlan(addi, compra, 6, 'p1')] } };

  it('la cuota del mes sale aunque la compra sea después del pago anterior', () => {
    const due = paymentDue(withPlan, [compra], new Date(2027, 0, 5), new Date(2026, 11, 20));
    expect(due).toMatchObject({ statement: 100_000, remaining: 100_000, status: 'pending' });
    expect(minimumPayment(withPlan, [compra], due)).toMatchObject({ amount: 100_000, remaining: 100_000 });
  });

  it('pagar la cuota deja el mes al día aunque quede deuda', () => {
    const ms = [compra, mv('transfer', 100_000, '2027-01-04')];
    const due = paymentDue(withPlan, ms, new Date(2027, 0, 5), new Date(2027, 0, 10));
    expect(due.status).toBe('paid');
    // Febrero: no queda vencido enero aunque se deban 500.000.
    const feb = paymentDue(withPlan, ms, new Date(2027, 1, 5), new Date(2027, 1, 1));
    expect(feb).toMatchObject({ statement: 100_000, status: 'pending' });
  });
});

describe('pago mínimo antes del corte', () => {
  const visa: Card = {
    id: 'v',
    kind: 'credit',
    name: 'Visa',
    issuer: 'Banco',
    last4: '',
    photo: null,
    photoPath: null,
    color: 0,
    baseBalance: 0,
    credit: { limit: 5_000_000, cutDay: 25, payDay: 10, rate: { kind: 'ea', value: 0 } },
    fee: { mode: 'none' },
    remindDays: 3,
    order: 0,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  } as unknown as Card;
  const mv = (id: string, date: string, amount: number): Movement =>
    ({ id, cardId: 'v', kind: 'expense', amount, description: '', category: null, linkId: null, date, createdAt: '', updatedAt: '' }) as Movement;

  it('suma las compras que van en el ciclo aunque no haya diferidos', () => {
    const now = new Date(2026, 11, 12);
    const movements = [mv('a', '2026-11-20', 100_000), mv('b', '2026-11-30', 80_000), mv('c', '2026-12-05', 20_000)];
    // Pago del 10 de enero: corte del 25 de diciembre, ciclo 26 nov – 25 dic.
    const due = paymentDue(visa, movements, new Date(2027, 0, 10), now);
    expect(due.status).toBe('open');
    const min = minimumPayment(visa, movements, due)!;
    expect(min.purchases).toBe(100_000);
    expect(min.amount).toBe(100_000);
  });

  it('no estima ciclos que aún no empiezan', () => {
    const now = new Date(2026, 11, 12);
    const due = paymentDue(visa, [mv('a', '2026-12-01', 50_000)], new Date(2027, 1, 10), now);
    expect(minimumPayment(visa, [mv('a', '2026-12-01', 50_000)], due)).toBeNull();
  });

  it('con el extracto cortado y sin diferidos no muestra mínimo', () => {
    const now = new Date(2026, 11, 28);
    const movements = [mv('a', '2026-12-01', 50_000)];
    const due = paymentDue(visa, movements, new Date(2027, 0, 10), now);
    expect(due.status).not.toBe('open');
    expect(minimumPayment(visa, movements, due)).toBeNull();
  });
});

describe('tarjeta registrada después del corte', () => {
  const gold = (created: string): Card =>
    ({
      id: 'g',
      kind: 'credit',
      name: 'Gold',
      issuer: 'Banco',
      last4: '',
      photo: null,
      photoPath: null,
      color: 0,
      baseBalance: 900_000,
      credit: { limit: 5_000_000, cutDay: 10, payDay: 25, rateKind: 'EA', deferred: [{ id: 'r', label: 'Rediferido', installment: 120_000, total: 12, lastMonth: '2027-06' }] },
      fee: { mode: 'fixed', amount: 38_000, threshold: 0 },
      remindDays: 3,
      order: 0,
      createdAt: created,
      updatedAt: created,
    }) as unknown as Card;

  it('no limita el mínimo a un extracto que Durgo no conoce', () => {
    const card = gold('2026-12-12T10:00:00Z');
    const due = paymentDue(card, [], new Date(2026, 11, 25), new Date(2026, 11, 12));
    expect(due.estimated).toBe(true);
    const min = minimumPayment(card, [], due)!;
    expect(min.amount).toBe(158_000);
  });

  it('no muestra mínimo en fechas pasadas que no se conocen', () => {
    const card = gold('2026-12-12T10:00:00Z');
    const due = paymentDue(card, [], new Date(2026, 10, 25), new Date(2026, 11, 12));
    expect(due.status).toBe('unknown');
    expect(minimumPayment(card, [], due)).toBeNull();
  });

  it('el próximo pago abierto es el del ciclo actual', () => {
    const card = gold('2026-12-12T10:00:00Z');
    const m = { id: 'x', cardId: 'g', kind: 'expense', amount: 50_000, description: '', category: null, linkId: null, date: '2026-12-11', createdAt: '', updatedAt: '' } as Movement;
    const due = openDue(card, [m], new Date(2026, 11, 12))!;
    expect(due.pay.getMonth()).toBe(0);
    expect(due.status).toBe('open');
    expect(minimumPayment(card, [m], due)!.amount).toBe(120_000 + 50_000 + 38_000);
  });
});
