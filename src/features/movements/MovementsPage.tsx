import { useMemo, useState } from 'react';
import type { Movement } from '../../data/types';
import { Button, Chip } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { Amount, EmptyState, PageHead } from '../../components/Page';
import { addDays, toISO } from '../../lib/dates';
import { paysCard, sortMovements } from '../../lib/finance';
import { sortedCards, useStore } from '../../store/useStore';
import { go } from '../../app/router';
import { useUI } from '../../app/ui';
import { MovementList } from './MovementList';
import { allCategories } from '../../data/categories';

type TypeFilter = 'all' | 'expense' | 'income' | 'transfer';
type Period = 'month' | 'prev' | '90' | 'all' | 'custom';

const PERIODS: { value: Period; label: string }[] = [
  { value: 'month', label: 'Este mes' },
  { value: 'prev', label: 'Mes anterior' },
  { value: '90', label: '3 meses' },
  { value: 'all', label: 'Todo' },
  { value: 'custom', label: 'Fechas' },
];

function matchesType(m: Movement, t: TypeFilter) {
  if (t === 'all') return true;
  // Los tres tipos de hoy; los movimientos antiguos (pagos, ajustes) caen donde corresponden.
  if (t === 'expense') return m.kind === 'expense';
  if (t === 'income') return m.kind === 'income' || m.kind === 'refund';
  return m.kind === 'transfer' || m.kind === 'payment' || m.kind === 'adjust';
}

function periodRange(p: Period, from: string, to: string): [string, string] {
  const now = new Date();
  const y = now.getFullYear();
  const mo = now.getMonth();
  switch (p) {
    case 'month':
      return [toISO(new Date(y, mo, 1)), toISO(new Date(y, mo + 1, 0))];
    case 'prev':
      return [toISO(new Date(y, mo - 1, 1)), toISO(new Date(y, mo, 0))];
    case '90':
      return [toISO(addDays(now, -90)), '9999-12-31'];
    case 'custom':
      return [from || '0000-01-01', to || '9999-12-31'];
    default:
      return ['0000-01-01', '9999-12-31'];
  }
}

export function MovementsPage({ cardId }: { cardId?: string }) {
  const rawCards = useStore((s) => s.cards);
  const all = useStore((s) => s.movements);
  const custom = useStore((s) => s.categories);
  const openMovement = useUI((s) => s.openMovement);
  const cards = useMemo(() => sortedCards(rawCards), [rawCards]);
  const card = cards.find((c) => c.id === cardId) ?? null;

  const [type, setType] = useState<TypeFilter>('all');
  const [period, setPeriod] = useState<Period>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [query, setQuery] = useState('');
  /** '' = todas; 'none' = compras e ingresos sin categoría. */
  const [category, setCategory] = useState('');

  const sorted = useMemo(() => sortMovements(all), [all]);
  const byId = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const hasAccounts = cards.some((c) => c.kind !== 'credit');

  const shown = useMemo(() => {
    const [a, b] = periodRange(period, from, to);
    const q = query.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, '');
    return sorted.filter((m) => {
      const c = byId.get(m.cardId);
      if (!c) return false;
      if (card && m.cardId !== card.id) return false;
      if (!matchesType(m, type)) return false;
      if (m.date < a || m.date > b) return false;
      if (category === 'none' && (m.category || !(m.kind === 'expense' || (m.kind === 'income' && c.kind !== 'credit')))) return false;
      if (category && category !== 'none' && m.category !== category) return false;
      if (!q) return true;
      return m.description.toLowerCase().includes(q) || (qDigits.length >= 3 && String(Math.abs(m.amount)).includes(qDigits));
    });
  }, [sorted, byId, card, type, period, from, to, query, category]);

  const totals = useMemo(() => {
    let purchases = 0;
    let payments = 0;
    for (const m of shown) {
      const c = byId.get(m.cardId)!;
      if (m.kind === 'expense') purchases += m.amount;
      else if (m.kind === 'refund') purchases -= m.amount;
      else if (paysCard(c, m)) payments += Math.abs(m.amount);
    }
    return { purchases, payments };
  }, [shown, byId]);

  const filtered = type !== 'all' || period !== 'all' || !!query || !!card || !!category;
  const clear = () => {
    setType('all');
    setPeriod('all');
    setQuery('');
    setCategory('');
    setFrom('');
    setTo('');
    if (card) go({ name: 'movements' }, true);
  };

  const typeOptions: { value: TypeFilter; label: string }[] = [
    { value: 'all', label: 'Todos' },
    { value: 'expense', label: 'Gastos' },
    { value: 'income', label: 'Ingresos' },
    { value: 'transfer', label: 'Transferencias' },
  ];

  return (
    <div className="page page--narrow">
      <PageHead
        title="Movimientos"
        subtitle={`${all.length} ${all.length === 1 ? 'registrado' : 'registrados'} en total`}
        actions={
          <>
            <Button size="sm" variant="secondary" onClick={() => useUI.getState().openImport(card?.id)}>
              <Icon name="download" size={16} />
              Importar extracto
            </Button>
            <Button size="sm" variant="secondary" onClick={() => go({ name: 'categories' })}>
              <Icon name="tag" size={16} />
              Categorías
            </Button>
            <Button size="sm" onClick={() => openMovement(card ? { cardId: card.id } : {})} className="hide-narrow">
              <Icon name="plus" size={16} strokeWidth={2.2} />
              Registrar
            </Button>
          </>
        }
      />

      <div className="filters">
        <div className="filters__row">
          <label className="select-wrap">
            <span className="sr-only">Tarjeta</span>
            <select
              className="input input--sm"
              value={card?.id ?? ''}
              onChange={(e) => go(e.target.value ? { name: 'movements', cardId: e.target.value } : { name: 'movements' }, true)}
            >
              <option value="">Todas las cuentas</option>
              {cards.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.last4 && c.kind !== 'cash' ? ` •${c.last4}` : ''}
                </option>
              ))}
            </select>
          </label>
          <label className="select-wrap">
            <span className="sr-only">Categoría</span>
            <select className="input input--sm" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">Todas las categorías</option>
              <optgroup label="Gastos">
                {allCategories('expense', custom).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </optgroup>
              {hasAccounts && (
                <optgroup label="Ingresos">
                  {allCategories('income', custom).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.id === 'other_in' ? 'Otros ingresos' : c.label}
                    </option>
                  ))}
                </optgroup>
              )}
              <option value="none">Sin categoría</option>
            </select>
          </label>
          <label className="search">
            <Icon name="search" size={16} />
            <span className="sr-only">Buscar por descripción o valor</span>
            <input className="input input--sm" type="search" placeholder="Buscar" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
        </div>

        <div className="chips chips--scroll" role="group" aria-label="Tipo">
          {typeOptions.map((o) => (
            <Chip key={o.value} selected={type === o.value} onClick={() => setType(o.value)} aria-pressed={type === o.value}>
              {o.label}
            </Chip>
          ))}
        </div>
        <div className="chips chips--scroll" role="group" aria-label="Periodo">
          {PERIODS.map((o) => (
            <Chip key={o.value} selected={period === o.value} onClick={() => setPeriod(o.value)} aria-pressed={period === o.value}>
              {o.label}
            </Chip>
          ))}
        </div>
        {period === 'custom' && (
          <div className="filters__row filters__dates">
            <label className="field">
              <span className="field__label">Desde</span>
              <input type="date" className="input input--sm" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label className="field">
              <span className="field__label">Hasta</span>
              <input type="date" className="input input--sm" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
            </label>
          </div>
        )}
      </div>

      {shown.length > 0 && (
        <div className="result-bar">
          <span className="muted">
            {shown.length} {shown.length === 1 ? 'movimiento' : 'movimientos'}
          </span>
          <span className="result-bar__sums">
            {totals.purchases !== 0 && (
              <span>
                Gastos netos <Amount value={totals.purchases} />
              </span>
            )}
            {totals.payments > 0 && (
              <span>
                Pagos <Amount value={totals.payments} />
              </span>
            )}
          </span>
        </div>
      )}

      {all.length === 0 ? (
        <EmptyState
          icon={<Icon name="receipt" size={28} strokeWidth={1.5} />}
          title="Aún no hay movimientos"
          action={
            <Button size="sm" onClick={() => openMovement()}>
              Registrar el primero
            </Button>
          }
        >
          Registra tus compras y pagos para seguir tu deuda y tus gastos del mes.
        </EmptyState>
      ) : shown.length === 0 ? (
        <EmptyState icon={<Icon name="search" size={26} strokeWidth={1.5} />} title="Nada con esos filtros" action={filtered && <Button variant="secondary" size="sm" onClick={clear}>Quitar filtros</Button>} />
      ) : (
        <MovementList movements={shown} cards={cards} showCard={!card} />
      )}
    </div>
  );
}
