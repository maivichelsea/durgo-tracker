import type { Card, Movement } from '../../data/types';
import { Tag } from '../../components/ui';
import { Amount } from '../../components/Page';
import { shortDate } from '../../lib/dates';
import { creditCycle, currentBalance, upcomingDues } from '../../lib/finance';
import { CardSwatch } from '../movements/MovementSheet';
import { KIND_LABEL } from './meta';
import { DueTag } from './DueTag';

interface Props {
  cards: Card[];
  movements: Movement[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

/** Vista de lista: los datos clave de cada tarjeta a la vista, sin abrirla. */
export function CardList({ cards, movements, selectedId, onSelect }: Props) {
  const dues = new Map(upcomingDues(cards, movements).map((d) => [d.cardId, d]));
  return (
    <ul className="clist">
      {cards.map((c) => {
        const balance = currentBalance(c, movements);
        const meta = [c.issuer, KIND_LABEL[c.kind], c.kind !== 'cash' && c.last4 ? `•••• ${c.last4}` : ''].filter(Boolean).join(' · ');
        return (
          <li key={c.id}>
            <button type="button" className={`citem ${c.id === selectedId ? 'is-on' : ''}`} onClick={() => onSelect(c.id)} aria-current={c.id === selectedId || undefined}>
              <span className="citem__head">
                <CardSwatch card={c} size="md" />
                <span className="citem__title">
                  <span className="citem__name">{c.name}</span>
                  <span className="citem__meta">{meta}</span>
                </span>
              </span>
              {c.kind === 'credit' && c.credit ? (
                <CreditFigures card={c} debt={balance} due={dues.get(c.id)} />
              ) : (
                <span className="citem__figures">
                  <span className="fig">
                    <span className="fig__label">{c.kind === 'cash' ? 'Efectivo' : 'Saldo'}</span>
                    <Amount value={balance} className={`fig__value ${balance < 0 ? 'neg' : ''}`} />
                  </span>
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function CreditFigures({ card, debt, due }: { card: Card; debt: number; due?: ReturnType<typeof upcomingDues>[number] }) {
  const c = card.credit!;
  const available = c.limit - debt;
  const used = c.limit > 0 ? Math.min(100, Math.max(0, (debt / c.limit) * 100)) : 0;
  const cycle = creditCycle(c.cutDay, c.payDay);
  return (
    <>
      <span className="citem__figures">
        <span className="fig">
          <span className="fig__label">Disponible</span>
          <Amount value={available} className={`fig__value ${available < 0 ? 'neg' : ''}`} />
        </span>
        <span className="fig">
          <span className="fig__label">Usado</span>
          <Amount value={debt} className="fig__value fig__value--sm" />
        </span>
        <span className="fig">
          <span className="fig__label">Cupo total</span>
          <Amount value={c.limit} className="fig__value fig__value--sm" />
        </span>
      </span>
      <span className={`meter meter--${used >= 90 ? 'danger' : used >= 70 ? 'warn' : 'ok'}`} aria-hidden="true">
        <i style={{ width: `${used}%` }} />
      </span>
      <span className="citem__dates">
        <span>
          Corte <b>{shortDate(cycle.cut)}</b>
        </span>
        <span>
          Pago <b>{shortDate(due?.pay ?? cycle.pay)}</b>
        </span>
        {due && <DueTag due={due} />}
      </span>
    </>
  );
}

export function UtilTag({ used }: { used: number }) {
  return <Tag tone={used >= 90 ? 'danger' : used >= 70 ? 'warn' : 'neutral'}>{Math.round(used)} % usado</Tag>;
}
