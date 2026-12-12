import { describe, expect, it } from 'vitest';
import type { Recurring } from '../data/types';
import { isSubscriptionCategory, occurrenceDate, occurrenceId, pendingMonths, recurringOf } from './recurring';

const netflix: Recurring = {
  id: '3f2a9c1e-7b4d-4e2a-9c1e-7b4d2e2a9c1e',
  cardId: 'c1',
  amount: 44_900,
  description: 'Netflix',
  category: 'subscriptions',
  day: 31,
  startMonth: '2026-10',
  throughMonth: '2026-10',
  active: true,
  firstMovementId: 'm-first',
  createdAt: '',
  updatedAt: '',
};

describe('suscripciones', () => {
  it('cobra el mismo día, o el último del mes si es más corto', () => {
    expect(occurrenceDate(31, '2026-11')).toBe('2026-11-30');
    expect(occurrenceDate(31, '2027-02')).toBe('2027-02-28');
    expect(occurrenceDate(5, '2026-12')).toBe('2026-12-05');
  });

  it('registra los meses que ya llegaron y no más', () => {
    expect(pendingMonths(netflix, '2026-12-12')).toEqual(['2026-11']);
    expect(pendingMonths(netflix, '2026-12-31')).toEqual(['2026-11', '2026-12']);
    expect(pendingMonths({ ...netflix, active: false }, '2026-12-31')).toEqual([]);
  });

  it('el id de cada mes es fijo y distinto por mes', () => {
    const a = occurrenceId(netflix.id, '2026-11');
    expect(a).toBe(occurrenceId(netflix.id, '2026-11'));
    expect(a).not.toBe(occurrenceId(netflix.id, '2026-12'));
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  });

  it('reconoce los movimientos de la suscripción', () => {
    expect(recurringOf({ id: 'm-first', date: '2026-10-31' }, [netflix])).toBe(netflix);
    expect(recurringOf({ id: occurrenceId(netflix.id, '2026-11'), date: '2026-11-30' }, [netflix])).toBe(netflix);
    expect(recurringOf({ id: 'otro', date: '2026-11-30' }, [netflix])).toBeNull();
  });

  it('sabe qué categorías son de suscripción', () => {
    const custom = [{ id: 'n', kind: 'expense' as const, label: 'Netflix', icon: 'svc:netflix', tone: 0, createdAt: '', updatedAt: '' }];
    expect(isSubscriptionCategory('subscriptions', [])).toBe(true);
    expect(isSubscriptionCategory('n', custom)).toBe(true);
    expect(isSubscriptionCategory('food', custom)).toBe(false);
  });
});
