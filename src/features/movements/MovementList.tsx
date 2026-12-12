import { useMemo } from 'react';
import type { Card, Movement } from '../../data/types';
import { Tag } from '../../components/ui';
import { Icon, type IconName } from '../../components/Icon';
import { Amount } from '../../components/Page';
import { dayLabel, fromISO, monthLabel } from '../../lib/dates';
import { isFuture, isInflow, kindLabel, paysCard } from '../../lib/finance';
import { useStore } from '../../store/useStore';
import { useUI } from '../../app/ui';
import { CardSwatch } from './MovementSheet';
import { MovementIcon } from '../../components/CategoryIcon';
import { useCategoryLookup } from '../../data/useCategories';
import { serviceFor } from '../../data/services';

const KIND_ICON: Record<Movement['kind'], IconName> = {
  expense: 'arrowUpRight',
  payment: 'check',
  income: 'arrowDownLeft',
  refund: 'undo',
  adjust: 'sliders',
  transfer: 'transfer',
};

interface Props {
  movements: Movement[];
  cards: Card[];
  /** Muestra la tarjeta de cada movimiento (en listas con varias tarjetas). */
  showCard?: boolean;
  /** Agrupa por mes con sus totales; si no, solo por día. */
  byMonth?: boolean;
}

/** Lista cronológica (más reciente arriba), agrupada por mes y día. Tocar una fila la edita. */
export function MovementList({ movements, cards, showCard, byMonth = true }: Props) {
  const byId = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);

  const groups = useMemo(() => {
    const out: { key: string; label: string; purchases: number; payments: number; days: { date: string; items: Movement[] }[] }[] = [];
    for (const m of movements) {
      const card = byId.get(m.cardId);
      if (!card) continue;
      const key = byMonth ? m.date.slice(0, 7) : 'all';
      let g = out[out.length - 1];
      if (!g || g.key !== key) {
        g = { key, label: byMonth ? monthLabel(fromISO(m.date)) : '', purchases: 0, payments: 0, days: [] };
        out.push(g);
      }
      if (m.kind === 'expense') g.purchases += m.amount;
      else if (m.kind === 'refund') g.purchases -= m.amount;
      else if (paysCard(card, m)) g.payments += Math.abs(m.amount);
      let day = g.days[g.days.length - 1];
      if (!day || day.date !== m.date) {
        day = { date: m.date, items: [] };
        g.days.push(day);
      }
      day.items.push(m);
    }
    return out;
  }, [movements, byId, byMonth]);

  return (
    <div className="mlist">
      {groups.map((g) => (
        <div key={g.key} className="month">
          {byMonth && (
            <div className="month__head">
              <span className="month__name">{g.label}</span>
              <span className="month__sum">
                {g.purchases !== 0 && (
                  <span>
                    Gastos <Amount value={g.purchases} />
                  </span>
                )}
                {g.payments > 0 && (
                  <span>
                    Pagos <Amount value={g.payments} />
                  </span>
                )}
              </span>
            </div>
          )}
          {g.days.map((day) => (
            <div key={day.date} className="day">
              <p className="day__label">
                {dayLabel(day.date)}
                {isFuture(day.date) && <Tag tone="accent">Programado</Tag>}
              </p>
              <ul className="rows">
                {day.items.map((m) => (
                  <MovementRow key={m.id} card={byId.get(m.cardId)!} m={m} showCard={showCard} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

export function MovementRow({ card, m, showCard }: { card: Card; m: Movement; showCard?: boolean }) {
  const openMovement = useUI((s) => s.openMovement);
  // Para leer la fila: lo que sale de tu bolsillo o sube la deuda es "−"; lo que entra o la baja es "+".
  const inflow = isInflow(card, m);
  const kind = kindLabel(card, m.kind);
  // En transferencias, la otra parte dice de dónde viene o a dónde va el dinero.
  const partner = useStore((s) => {
    if (m.kind !== 'transfer' || !m.linkId) return null;
    const other = s.movements.find((x) => x.linkId === m.linkId && x.id !== m.id && x.kind === 'transfer');
    return other ? (s.cards.find((c) => c.id === other.cardId) ?? null) : null;
  });
  const transferTitle = partner
    ? m.amount < 0
      ? partner.kind === 'cash'
        ? 'Retiro en cajero'
        : partner.kind === 'credit'
          ? `Pago a ${partner.name}`
          : `A ${partner.name}`
      : `Desde ${partner.name}`
    : null;
  const categoryById = useCategoryLookup();
  const cat = categoryById(m.category);
  const service = serviceFor(m);
  const catLabel = cat && (m.kind === 'expense' || m.kind === 'income') ? cat.label : null;
  const title = m.description || transferTitle || service?.name || catLabel || kind;
  // Subtítulo: la categoría (en compras e ingresos) o el tipo, y la tarjeta si la lista mezcla varias.
  let label: string | null = catLabel ?? (m.description && transferTitle ? transferTitle : kind);
  if (label === title) label = catLabel ? kind : null;
  const sub = [label, showCard ? card.name : null].filter(Boolean).join(' · ');
  const icon = service || cat ? <MovementIcon m={m} /> : null;
  return (
    <li>
      <button type="button" className="row" onClick={() => openMovement({ movement: m })} aria-label={`${kind}: ${title}. Editar`}>
        <span className={`row__icon ${icon ? 'row__icon--custom' : `row__icon--${m.kind}`}`} aria-hidden="true">
          {icon ?? <Icon name={KIND_ICON[m.kind]} size={16} />}
          {showCard && <CardSwatch card={card} />}
        </span>
        <span className="row__text">
          <span className="row__title">{title}</span>
          {sub && <span className="row__sub">{sub}</span>}
        </span>
        <Amount value={Math.abs(m.amount)} sign={inflow ? '+' : '−'} className={`row__amount ${inflow ? 'pos' : ''}`} />
      </button>
    </li>
  );
}
