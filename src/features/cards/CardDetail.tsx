import { useMemo, useState } from 'react';
import type { Card, Movement } from '../../data/types';
import { Button, IconButton, Segmented, Tag } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { Amount, EmptyState } from '../../components/Page';
import { addDays, inDays, nextOnDay, shortDate } from '../../lib/dates';
import {
  convertRate,
  creditCycle,
  currentBalance,
  feeStatus,
  isInflow,
  isLoan,
  minimumPayment,
  paymentDue,
  sortMovements,
  upcomingDues,
  utilTone,
} from '../../lib/finance';
import { downloadCalendar } from '../../lib/ics';
import { cop } from '../../lib/money';
import { useStore } from '../../store/useStore';
import { href } from '../../app/router';
import { useUI } from '../../app/ui';
import { MovementList } from '../movements/MovementList';
import { kindLabel } from './meta';
import { DueTag } from './DueTag';
import { DeferredSection, MinimumLine } from './DeferredSection';

interface Props {
  card: Card;
  onBack?: () => void;
}

type Filter = 'all' | 'out' | 'in';

const pct = (n: number) => `${n.toLocaleString('es-CO', { maximumFractionDigits: 2 })} %`;

export function CardDetail({ card, onBack }: Props) {
  const all = useStore((s) => s.movements);
  const cards = useStore((s) => s.cards);
  const openMovement = useUI((s) => s.openMovement);
  const openCard = useUI((s) => s.openCard);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');

  const mine = useMemo(() => sortMovements(all.filter((m) => m.cardId === card.id)), [all, card.id]);
  const balance = currentBalance(card, all);
  const isCredit = card.kind === 'credit' && card.credit;

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, '');
    return mine.filter((m) => {
      // Salidas = lo que sube la deuda o baja el saldo; entradas = lo demás. Los ajustes salen solo en "Todos".
      if (filter !== 'all' && (m.kind === 'adjust' || isInflow(card, m) !== (filter === 'in'))) return false;
      return !q || m.description.toLowerCase().includes(q) || (qDigits.length >= 3 && String(Math.abs(m.amount)).includes(qDigits));
    });
  }, [mine, filter, query, card]);

  const inLabel = card.kind === 'credit' ? 'Pagos y devoluciones' : 'Entradas';
  const outLabel = card.kind === 'credit' ? 'Gastos' : 'Salidas';

  return (
    <section className="detail" aria-labelledby="detail-title">
      <header className="detail__head">
        {onBack && (
          <IconButton label="Ver todas las cuentas" onClick={onBack} className="detail__back">
            <Icon name="arrowLeft" />
          </IconButton>
        )}
        <div className="detail__title">
          <h2 id="detail-title">{card.name}</h2>
          <p className="muted">
            {[card.issuer, kindLabel(card), card.kind !== 'cash' && card.last4 ? `•••• ${card.last4}` : ''].filter(Boolean).join(' · ')}
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => openCard(card)}>
          <Icon name="pencil" size={15} />
          Editar
        </Button>
      </header>

      {isCredit ? <CreditSummary card={card} debt={balance} movements={all} cards={cards} /> : <BalanceSummary card={card} balance={balance} />}

      <div className={`quick ${isCredit && !isLoan(card) ? 'quick--3' : 'quick--2'}`}>
        <Button variant="secondary" onClick={() => openMovement({ cardId: card.id, kind: 'expense' })}>
          <Icon name="arrowUpRight" size={16} />
          {isLoan(card) ? 'Compra' : 'Gasto'}
        </Button>
        {isCredit ? (
          // Pagar la tarjeta = transferencia desde una cuenta hacia ella.
          <Button variant="secondary" onClick={() => openMovement({ kind: 'transfer', toId: card.id })}>
            <Icon name="transfer" size={16} />
            Pagar
          </Button>
        ) : (
          <Button variant="secondary" onClick={() => openMovement({ cardId: card.id, kind: 'income' })}>
            <Icon name="arrowDownLeft" size={16} />
            Ingreso
          </Button>
        )}
        {isCredit && !isLoan(card) && (
          // Avance: sale de la tarjeta hacia una cuenta (o efectivo), con su comisión.
          <Button variant="secondary" onClick={() => openMovement({ cardId: card.id, kind: 'transfer' })}>
            <Icon name="cash" size={16} />
            Avance
          </Button>
        )}
      </div>

      <button type="button" className="link-btn import-link" onClick={() => useUI.getState().openImport(card.id)}>
        <Icon name="download" size={16} />
        Importar extracto en PDF
      </button>

      <FeeRow card={card} movements={all} />

      {isCredit && <DeferredSection card={card} />}

      {/* Movimientos */}
      <div className="moves">
        <div className="moves__head">
          <h3>
            Movimientos <span className="muted tnum">{mine.length}</span>
          </h3>
          {mine.length > 0 && (
            <a className="link-btn" href={href({ name: 'movements', cardId: card.id })}>
              Filtrar por fecha
            </a>
          )}
        </div>

        {mine.length > 0 && (
          <div className="moves__tools">
            <Segmented
              size="sm"
              label="Filtrar movimientos"
              options={[
                { value: 'all', label: 'Todos' },
                { value: 'out', label: outLabel },
                { value: 'in', label: inLabel },
              ]}
              value={filter}
              onChange={setFilter}
            />
            <label className="search">
              <Icon name="search" size={16} />
              <span className="sr-only">Buscar movimientos</span>
              <input className="input input--sm" type="search" placeholder="Buscar" value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
          </div>
        )}

        {mine.length === 0 ? (
          <EmptyState icon={<Icon name="receipt" size={28} strokeWidth={1.5} />} title="Aún no hay movimientos">
            {card.kind === 'credit'
              ? isLoan(card)
                ? 'Registra tus compras y abonos para seguir la deuda y las cuotas.'
                : 'Registra tus compras y pagos para seguir la deuda y la cuota de manejo.'
              : 'Registra tus gastos e ingresos para seguir el saldo.'}
          </EmptyState>
        ) : shown.length === 0 ? (
          <p className="muted moves__none">No hay movimientos con ese filtro.</p>
        ) : (
          <MovementList movements={shown} cards={[card]} />
        )}
      </div>
    </section>
  );
}

function CreditSummary({ card, debt, movements, cards }: { card: Card; debt: number; movements: Movement[]; cards: Card[] }) {
  const c = card.credit!;
  const due = upcomingDues(
    cards.filter((x) => x.id === card.id),
    movements,
  )[0];
  const available = c.limit - debt;
  const used = c.limit > 0 ? Math.min(100, Math.max(0, (debt / c.limit) * 100)) : 0;
  const cycle = creditCycle(c.cutDay, c.payDay);
  const rate = c.rate ? convertRate(c.rate, c.rateKind) : null;
  const tone = utilTone(used);
  const min = due ? minimumPayment(card, movements, due) : null;
  const loan = isLoan(card);
  // Si el extracto anterior sigue por pagar, también se muestra cómo va el siguiente (antes de su corte).
  const nextDue = due && !loan && due.status !== 'open' ? paymentDue(card, movements, nextOnDay(c.payDay, addDays(due.pay, 1))) : null;
  const nextMin = nextDue?.status === 'open' ? minimumPayment(card, movements, nextDue) : null;

  return (
    <>
      {loan ? (
        <div className="balance">
          <p className="balance__label">Debes</p>
          <p className="balance__amount">
            <Amount value={debt} />
          </p>
          {c.limit > 0 && (
            <>
              <div
                className={`meter meter--${tone}`}
                role="meter"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(used)}
                aria-label="Cupo usado"
              >
                <i style={{ width: `${used}%` }} />
              </div>
              <div className="balance__legend tnum">
                <span>
                  Disponible <b className="amt">{cop(available)}</b>
                </span>
                <span>
                  Cupo <b className="amt">{cop(c.limit)}</b>
                </span>
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="balance">
          <p className="balance__label">Disponible</p>
          <p className={`balance__amount ${available < 0 ? 'neg' : ''}`}>
            <Amount value={available} />
          </p>
          <div
            className={`meter meter--${tone}`}
            role="meter"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(used)}
            aria-label="Cupo usado"
          >
            <i style={{ width: `${used}%` }} />
          </div>
          <div className="balance__legend tnum">
            <span>
              Usado <b className="amt">{cop(debt)}</b> · {Math.round(used)} %
            </span>
            <span>
              Cupo total <b className="amt">{cop(c.limit)}</b>
            </span>
          </div>
        </div>
      )}

      <div className="facts">
        <div className="fact">
          <span className="fact__icon">
            <Icon name="calendar" size={16} />
          </span>
          <span className="fact__label">{loan ? 'Pago de la cuota' : 'Pago límite'}</span>
          <span className="fact__value">{shortDate(due?.pay ?? cycle.pay)}</span>
          <span className="fact__sub">{due ? <DueTag due={due} /> : inDays(cycle.daysToPay)}</span>
        </div>
        <div className="fact">
          <span className="fact__icon">
            <Icon name="percent" size={16} />
          </span>
          <span className="fact__label">Tasa</span>
          {rate ? (
            <>
              <span className="fact__value tnum">{pct(rate.mv)} M.V.</span>
              <span className="fact__sub tnum">{pct(rate.ea)} E.A.</span>
            </>
          ) : (
            <>
              <span className="fact__value muted">Sin dato</span>
              <span className="fact__sub">Agrégala en Editar</span>
            </>
          )}
        </div>
      </div>

      {due && !loan && <DueLine due={due} />}
      {min && <MinimumLine min={min} open={due!.status === 'open'} loan={loan} />}
      {nextMin && <MinimumLine min={nextMin} open title={`Mínimo del ${shortDate(nextDue!.pay)}`} />}

      <div className="remind">
        <Icon name="bell" size={16} />
        <span>
          {card.remindDays > 0
            ? `Te recordamos el pago ${card.remindDays === 1 ? '1 día' : `${card.remindDays} días`} antes.`
            : 'Sin recordatorio de pago.'}
        </span>
        <button type="button" className="link-btn" onClick={() => downloadCalendar(card)}>
          Añadir al calendario
        </button>
      </div>
    </>
  );
}

/** Lo que dice el extracto: cuánto era, cuánto se ha pagado y cuánto falta. */
function DueLine({ due }: { due: NonNullable<ReturnType<typeof upcomingDues>[number]> }) {
  if (due.status === 'open') {
    return (
      <p className="due-line">
        El extracto que se paga el <b>{shortDate(due.pay)}</b> aún no sale.
      </p>
    );
  }
  if (due.status === 'none' || due.status === 'unknown') return null;
  return (
    <p className={`due-line due-line--${due.status}`}>
      Extracto
      {due.estimated ? ' (aprox.)' : ''}: <b className="amt tnum">{cop(due.statement)}</b>
      {due.paid > 0 && (
        <>
          {' '}
          · pagado <b className="amt tnum">{cop(Math.min(due.paid, due.statement))}</b>
        </>
      )}
      {due.remaining > 0 ? (
        <>
          {' '}
          · falta <b className="amt tnum">{cop(due.remaining)}</b>
        </>
      ) : (
        ' · al día'
      )}
    </p>
  );
}

function BalanceSummary({ card, balance }: { card: Card; balance: number }) {
  return (
    <div className="balance">
      <p className="balance__label">{card.kind === 'cash' ? 'Efectivo' : 'Saldo'}</p>
      <p className={`balance__amount ${balance < 0 ? 'neg' : ''}`}>
        <Amount value={balance} />
      </p>
    </div>
  );
}

function FeeRow({ card, movements }: { card: Card; movements: Movement[] }) {
  const s = feeStatus(card, movements);
  if (s.state === 'none') return null;
  const period = card.kind === 'credit' ? 'este ciclo' : 'este mes';
  return (
    <div className={`fee ${s.state === 'waived' ? 'fee--ok' : ''}`}>
      <div className="fee__top">
        <span className="fee__label">Cuota de manejo</span>
        {s.state === 'charged' && <Tag>{cop(s.amount)} / mes</Tag>}
        {s.state === 'waived' && (
          <Tag tone="ok">
            <Icon name="check" size={13} strokeWidth={2.4} />
            No la pagas {period}
          </Tag>
        )}
        {s.state === 'pending' && <Tag tone="warn">{cop(s.amount)}</Tag>}
      </div>
      {s.state !== 'charged' && (
        <>
          <div className={`meter meter--${s.state === 'waived' ? 'ok' : 'accent'}`} aria-hidden="true">
            <i style={{ width: `${Math.min(100, (s.spent / s.threshold) * 100)}%` }} />
          </div>
          <p className="fee__text tnum">
            {s.state === 'waived'
              ? `Llevas ${cop(s.spent)} en compras ${period}; el mínimo era ${cop(s.threshold)}.`
              : `Te faltan ${cop(s.missing)} en compras ${period} para no pagarla (llevas ${cop(s.spent)} de ${cop(s.threshold)}).`}
          </p>
        </>
      )}
    </div>
  );
}
