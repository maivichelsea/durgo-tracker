import { describe, expect, it } from 'vitest';
import { detectService, serviceFor } from './services';
import { categoriesFor, categoryById } from './categories';

describe('servicios conocidos', () => {
  it('reconoce el servicio en la descripción', () => {
    expect(detectService('Netflix diciembre')?.id).toBe('netflix');
    expect(detectService('Suscripción SPOTIFY familiar')?.id).toBe('spotify');
    expect(detectService('YouTube Music')?.id).toBe('youtube-music');
    expect(detectService('Disney+')?.id).toBe('disney');
  });
  it('solo palabras completas', () => {
    expect(detectService('Pago máximo del mes')).toBeNull();
    expect(detectService('Max')?.id).toBe('max');
  });
  it('Rappi Prime no es Prime Video', () => {
    expect(detectService('Rappi Prime')?.id).toBe('rappi');
    expect(detectService('Amazon Prime')?.id).toBe('prime');
  });
  it('el logo solo aparece en suscripciones o sin categoría', () => {
    expect(serviceFor({ kind: 'expense', category: 'subscriptions', description: 'Netflix' })?.id).toBe('netflix');
    expect(serviceFor({ kind: 'expense', category: null, description: 'Netflix' })?.id).toBe('netflix');
    expect(serviceFor({ kind: 'expense', category: 'transport', description: 'Uber' })).toBeNull();
    expect(serviceFor({ kind: 'payment', category: null, description: 'Netflix' })).toBeNull();
  });
});

describe('categorías por tipo', () => {
  it('gastos y devoluciones usan las de gasto; ingresos a cuentas las de ingreso', () => {
    expect(categoriesFor('expense', true).some((c) => c.id === 'food')).toBe(true);
    expect(categoriesFor('refund', false).some((c) => c.id === 'food')).toBe(true);
    expect(categoriesFor('income', false).some((c) => c.id === 'salary')).toBe(true);
    expect(categoriesFor('income', true)).toHaveLength(0);
    expect(categoriesFor('payment', false)).toHaveLength(0);
    expect(categoriesFor('adjust', true)).toHaveLength(0);
  });
});

describe('categorías propias', () => {
  const own = { id: 'u1', kind: 'expense' as const, label: 'Gimnasio', icon: 'heart', tone: 3, createdAt: '', updatedAt: '' };
  it('aparecen primero en su tipo y se encuentran por id', () => {
    expect(categoriesFor('expense', false, [own])[0].id).toBe('u1');
    expect(categoriesFor('income', false, [own]).some((c) => c.id === 'u1')).toBe(false);
    expect(categoryById('u1', [own])?.label).toBe('Gimnasio');
    expect(categoryById('u1')).toBeNull();
  });
  it('puede usar el logo de un servicio como ícono', () => {
    expect(categoryById('u1', [{ ...own, icon: 'svc:netflix' }])?.service?.id).toBe('netflix');
    expect(categoryById('u1', [{ ...own, icon: 'svc:nope' }])?.service).toBeUndefined();
  });
  it('un ícono desconocido cae en uno seguro', () => {
    expect(categoryById('u1', [{ ...own, icon: 'nope' }])?.icon).toBe('tag');
  });
});
