import { useMemo, useState } from 'react';
import type { Card, Movement } from '../../data/types';
import { Button, IconButton, Segmented, Tag } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { dayLabel, fromISO, inDays, monthLabel, shortDate } from '../../lib/dates';
import { convertRate, creditCycle, currentBalance, feeStatus, isFuture, sortMovements } from '../../lib/finance';
import { downloadCalendar } from '../../lib/ics';
import { cop } from '../../lib/money';
import { useStore } from '../../store/useStore';
import { KIND_LABEL } from './meta';
import { MovementForm } from './MovementForm';

interface Props {
  card: Card;
  onEdit: () => void;
  onBack?: () => void;
}

type Filter = 'all' | 'out' | 'in';

const pct = (n: number) => `${n.toLocaleString('es-CO', { maximumFractionDigits: 2 })} %`;

export function CardDetail({ card, onEdit, onBack }: Props) {
  const all = useStore((s) => s.movements);
  const [editing, setEditing] = useState<Movement | 'new' | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');

  const mine = useMemo(() => sortMovements(all.filter((m) => m.cardId === card.id)), [all, card.id]);
  const balance = currentBalance(card, all);
  const isCredit = card.kind === 'credit' && card.credit;

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return mine.filter((m) => {
      if (filter === 'out' && m.kind !== 'expense') return false;
      if (filter === 'in' && m.kind === 'expense') return false;
      return !q || m.description.toLowerCase().includes(q) || String(m.amount).includes(q.replace(/\D/g, '') || '§');
    });
  }, [mine, filter, query]);

  // Agrupar por mes y, dentro del mes, por día.
  const groups = useMemo(() => {
    const out: { key: string; label: string; out: number; in: number; days: { date: string; items: Movement[] }[] }[] = [];
    for (const m of shown) {
      const key = m.date.slice(0, 7);
      let g = out[out.length - 1];
      if (!g || g.key !== key) {
        g = { key, label: monthLabel(fromISO(m.date)), out: 0, in: 0, days: [] };
        out.push(g);
      }
      if (m.kind === 'expense') g.out += m.amount;
      else g.in += m.amount;
      let day = g.days[g.days.length - 1];
      if (!day || day.date !== m.date) {
        day = { date: m.date, items: [] };
        g.days.push(day);
      }
      day.items.push(m);
    }
    return out;
  }, [shown]);

  const inLabel = card.kind === 'credit' ? 'Pagos' : 'Ingresos';
  const outLabel = card.kind === 'credit' ? 'Compras' : 'Gastos';

  return (
    <section className="detail" aria-labelledby="detail-title">
      <header className="detail__head">
        {onBack && (
          <IconButton label="Ver todas las tarjetas" onClick={onBack} className="detail__back">
            <Icon name="arrowLeft" />
          </IconButton>
        )}
        <div className="detail__title">
          <h2 id="detail-title">{card.name}</h2>
          <p className="muted">
            {[card.issuer, KIND_LABEL[card.kind], card.kind !== 'cash' && card.last4 ? `•••• ${card.last4}` : ''].filter(Boolean).join(' · ')}
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={onEdit}>
          <Icon name="pencil" size={15} />
          Editar
        </Button>
      </header>

      {isCredit ? <CreditSummary card={card} debt={balance} /> : <BalanceSummary card={card} balance={balance} />}

      <FeeRow card={card} movements={all} />

      {/* Movimientos */}
      <div className="moves">
        <div className="moves__head">
          <h3>
            Movimientos <span className="muted tnum">{mine.length}</span>
          </h3>
          <Button size="sm" onClick={() => setEditing('new')}>
            <Icon name="plus" size={16} strokeWidth={2.2} />
            Agregar
          </Button>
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
              <input className="input" type="search" placeholder="Buscar" value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
          </div>
        )}

        {mine.length === 0 ? (
          <div className="empty">
            <Icon name="receipt" size={28} strokeWidth={1.5} />
            <p>
              <b>Aún no hay movimientos</b>
            </p>
            <p className="muted">
              {card.kind === 'credit'
                ? 'Agrega tus compras y pagos para seguir la deuda y la cuota de manejo.'
                : 'Agrega tus gastos e ingresos para seguir el saldo.'}
            </p>
          </div>
        ) : shown.length === 0 ? (
          <p className="muted moves__none">No hay movimientos con ese filtro.</p>
        ) : (
          groups.map((g) => (
            <div key={g.key} className="month">
              <div className="month__head">
                <span className="month__name">{g.label}</span>
                <span className="month__sum tnum">
                  {g.out > 0 && <span>−{cop(g.out)}</span>}
                  {g.in > 0 && <span className="pos">+{cop(g.in)}</span>}
                </span>
              </div>
              {g.days.map((day) => (
                <div key={day.date} className="day">
                  <p className="day__label">
                    {dayLabel(day.date)}
                    {isFuture(day.date) && <Tag tone="accent">Programado</Tag>}
                  </p>
                  <ul className="rows">
                    {day.items.map((m) => (
                      <MovementRow key={m.id} card={card} m={m} onClick={() => setEditing(m)} />
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ))
        )}
      </div>

      {editing && <MovementForm card={card} movement={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </section>
  );
}

function MovementRow({ card, m, onClick }: { card: Card; m: Movement; onClick: () => void }) {
  // Para leer la fila: lo que sale de tu bolsillo es "−"; lo que entra o baja la deuda es "+".
  const isOut = m.kind === 'expense';
  const kindName = m.kind === 'expense' ? (card.kind === 'credit' ? 'Compra' : 'Gasto') : m.kind === 'payment' ? 'Pago' : 'Ingreso';
  return (
    <li>
      <button type="button" className="row" onClick={onClick}>
        <span className={`row__icon ${isOut ? '' : 'row__icon--in'}`} aria-hidden="true">
          <Icon name={isOut ? 'arrowUpRight' : 'arrowDownLeft'} size={16} />
        </span>
        <span className="row__text">
          <span className="row__title">{m.description || kindName}</span>
          {m.description && <span className="row__sub">{kindName}</span>}
        </span>
        <span className={`row__amount tnum ${isOut ? '' : 'pos'}`}>
          {isOut ? '−' : '+'}
          {cop(m.amount)}
        </span>
      </button>
    </li>
  );
}

function CreditSummary({ card, debt }: { card: Card; debt: number }) {
  const c = card.credit!;
  const available = c.limit - debt;
  const used = c.limit > 0 ? Math.min(100, Math.max(0, (debt / c.limit) * 100)) : 0;
  const cycle = creditCycle(c.cutDay, c.payDay);
  const rate = c.rate ? convertRate(c.rate, c.rateKind) : null;
  const tone = used >= 90 ? 'danger' : used >= 70 ? 'warn' : 'ok';

  return (
    <>
      <div className="balance">
        <p className="balance__label">Disponible</p>
        <p className={`balance__amount tnum ${available < 0 ? 'neg' : ''}`}>{cop(available)}</p>
        <div className={`meter meter--${tone}`} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(used)} aria-label="Cupo usado">
          <i style={{ width: `${used}%` }} />
        </div>
        <div className="balance__legend tnum">
          <span>
            Deuda <b>{cop(debt)}</b>
          </span>
          <span>
            Cupo <b>{cop(c.limit)}</b>
          </span>
        </div>
      </div>

      <div className="facts">
        <div className="fact">
          <span className="fact__icon">
            <Icon name="scissors" size={16} />
          </span>
          <span className="fact__label">Corte</span>
          <span className="fact__value">{shortDate(cycle.cut)}</span>
          <span className="fact__sub">{inDays(cycle.daysToCut)}</span>
        </div>
        <div className={`fact ${debt > 0 && cycle.daysToPay <= Math.max(card.remindDays, 3) ? 'fact--warn' : ''}`}>
          <span className="fact__icon">
            <Icon name="calendar" size={16} />
          </span>
          <span className="fact__label">Pago</span>
          <span className="fact__value">{shortDate(cycle.pay)}</span>
          <span className="fact__sub">{inDays(cycle.daysToPay)}</span>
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

      <div className="remind">
        <Icon name="bell" size={16} />
        <span>{card.remindDays > 0 ? `Te recordamos el pago ${card.remindDays === 1 ? '1 día' : `${card.remindDays} días`} antes.` : 'Sin recordatorio de pago.'}</span>
        <button type="button" className="link-btn" onClick={() => downloadCalendar(card)}>
          Añadir al calendario
        </button>
      </div>
    </>
  );
}

function BalanceSummary({ card, balance }: { card: Card; balance: number }) {
  return (
    <div className="balance">
      <p className="balance__label">{card.kind === 'cash' ? 'Efectivo' : 'Saldo'}</p>
      <p className={`balance__amount tnum ${balance < 0 ? 'neg' : ''}`}>{cop(balance)}</p>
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
