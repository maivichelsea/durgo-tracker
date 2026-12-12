import { useMemo } from 'react';
import type { Card, Movement } from '../../data/types';
import { Icon, type IconName } from '../../components/Icon';
import { Amount, Section } from '../../components/Page';
import { shortDate, toISO, today } from '../../lib/dates';
import { currentBalance, isLoan, minimumPayment, monthSummary, shiftMonth, sortMovements, upcomingDues, utilTone, type PaymentDue } from '../../lib/finance';
import { Tag } from '../../components/ui';
import { sortedCards, useStore } from '../../store/useStore';
import { href } from '../../app/router';
import { useUI } from '../../app/ui';
import { CardSwatch } from '../movements/MovementSheet';
import { MovementList } from '../movements/MovementList';
import { DueTag } from '../cards/DueTag';
import { SubscriptionsSection } from './SubscriptionsSection';

export function HomePage() {
  const rawCards = useStore((s) => s.cards);
  const movements = useStore((s) => s.movements);
  const cards = useMemo(() => sortedCards(rawCards), [rawCards]);
  const ui = useUI();

  const totals = useMemo(() => {
    let money = 0;
    let cash = 0;
    let debt = 0;
    let limit = 0;
    let loanDebt = 0;
    for (const c of cards) {
      const b = currentBalance(c, movements);
      if (isLoan(c)) loanDebt += b;
      else if (c.kind === 'credit') {
        debt += b;
        limit += c.credit?.limit ?? 0;
      } else if (c.kind === 'cash') cash += b;
      else money += b;
    }
    const credit = cards.filter((c) => c.kind === 'credit' && !isLoan(c)).length;
    const loans = cards.filter(isLoan).length;
    const accounts = cards.filter((c) => c.kind === 'debit' || c.kind === 'wallet').length;
    return { money, cash, debt, limit, available: limit - debt, used: limit > 0 ? (debt / limit) * 100 : 0, credit, accounts, loans, loanDebt };
  }, [cards, movements]);

  const dues = useMemo(() => upcomingDues(cards, movements), [cards, movements]);
  const month = useMemo(() => {
    const key = today().slice(0, 7);
    const now = monthSummary(cards, movements, key);
    // Comparación justa: el mes pasado hasta el mismo día, no el mes completo.
    const day = Number(today().slice(8));
    const prevKey = shiftMonth(key, -1);
    const [py, pm] = prevKey.split('-').map(Number);
    const cutoff = toISO(new Date(py, pm - 1, Math.min(day, new Date(py, pm, 0).getDate())));
    const prev = monthSummary(
      cards,
      movements.filter((m) => m.date <= cutoff),
      prevKey,
    );
    return { now, prev };
  }, [cards, movements]);

  const recent = useMemo(() => sortMovements(movements.filter((m) => m.date <= today())).slice(0, 6), [movements]);

  return (
    <div className="page home">
      <p className="home__date muted">{capitalize(longToday())}</p>

      {/* Cifras principales */}
      <section className="hero" aria-label="Resumen">
        {/* Lo primero: el dinero que tienes ahora (cuentas + efectivo). Los créditos no suman. */}
        <div className="hero__main">
          <p className="hero__label">Tienes disponible</p>
          <p className={`hero__value ${totals.money + totals.cash < 0 ? 'neg' : ''}`}>
            <Amount value={totals.money + totals.cash} />
          </p>
          <p className="hero__sub">Lo que hay en tus cuentas y en efectivo. No incluye el cupo de las tarjetas.</p>
        </div>
        <div className="hero__side">
          {totals.accounts > 0 && <Stat label="En cuentas" value={totals.money} />}
          <Stat label="Efectivo" value={totals.cash} icon="cash" onClick={() => ui.setCash(true)} />
          {totals.credit > 0 && (
            <Stat
              label="Deuda en tarjetas"
              value={totals.debt}
              hint={
                <>
                  Usas el {Math.round(totals.used)} % del cupo · quedan <Amount value={totals.available} />
                </>
              }
              tone={utilTone(totals.used)}
              used={totals.used}
            />
          )}
          {totals.loans > 0 && <Stat label="Deuda en créditos" value={totals.loanDebt} />}
        </div>
      </section>

      {/* Acciones rápidas */}
      <div className="quick" role="group" aria-label="Acciones rápidas">
        <QuickAction icon="arrowUpRight" label="Gasto" onClick={() => ui.openMovement({ kind: 'expense' })} />
        <QuickAction icon="arrowDownLeft" label="Ingreso" onClick={() => ui.openMovement({ kind: 'income' })} />
        <QuickAction
          icon="transfer"
          label="Transferir"
          // Si hay una tarjeta por pagar, se propone como destino.
          onClick={() => ui.openMovement({ kind: 'transfer', toId: dues.find((d) => d.remaining > 0)?.cardId })}
        />
      </div>

      <div className="home__grid">
        <div className="home__col">
          {dues.length > 0 && (
            <Section
              title="Próximos pagos"
              action={
                <a className="link-btn" href={href({ name: 'calendar' })}>
                  Calendario
                </a>
              }
            >
              <ul className="dues">
                {dues.map((d) => (
                  <DueRow key={d.cardId} due={d} card={cards.find((c) => c.id === d.cardId)!} movements={movements} />
                ))}
              </ul>
            </Section>
          )}

          <SubscriptionsSection cards={cards} movements={movements} />

          <Section
            title="Este mes"
            action={
              <a className="link-btn" href={href({ name: 'insights' })}>
                Análisis
              </a>
            }
          >
            <div className="month-stats">
              <div className="mstat">
                <span className="mstat__label">Gastos del mes</span>
                <Amount value={month.now.netPurchases} className="mstat__value" />
                <Compare now={month.now.netPurchases} prev={month.prev.netPurchases} />
              </div>
              <div className="mstat">
                <span className="mstat__label">Pagos a tarjetas</span>
                <Amount value={month.now.payments} className="mstat__value" />
                <span className="mstat__note">Bajan la deuda; no son gasto.</span>
              </div>
            </div>
            {month.now.refunds > 0 && (
              <p className="muted small">
                Ya descontamos <Amount value={month.now.refunds} /> en devoluciones.
              </p>
            )}
          </Section>
        </div>

        <div className="home__col">
          <Section
            title="Tus cuentas"
            action={
              <a className="link-btn" href={href({ name: 'cards' })}>
                Ver todas
              </a>
            }
          >
            <ul className="mini-cards">
              {cards
                .filter((c) => c.kind !== 'cash')
                .map((c) => (
                <MiniCard key={c.id} card={c} balance={currentBalance(c, movements)} due={dues.find((d) => d.cardId === c.id)} />
              ))}
            </ul>
          </Section>

          <Section
            title="Últimos movimientos"
            action={
              recent.length > 0 && (
                <a className="link-btn" href={href({ name: 'movements' })}>
                  Ver todos
                </a>
              )
            }
          >
            {recent.length ? (
              <MovementList movements={recent} cards={cards} showCard byMonth={false} />
            ) : (
              <p className="muted small">Aún no registras movimientos. Usa “Gasto” cuando pagues con una tarjeta o cuenta.</p>
            )}
          </Section>
        </div>
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  icon,
  onClick,
  hint,
  tone,
  used,
}: {
  label: string;
  value: number;
  icon?: IconName;
  onClick?: () => void;
  hint?: React.ReactNode;
  tone?: 'ok' | 'warn' | 'danger';
  used?: number;
}) {
  const body = (
    <>
      <span className="stat__label">
        {icon && <Icon name={icon} size={14} />}
        {label}
      </span>
      <Amount value={value} className={`stat__value ${value < 0 ? 'neg' : ''}`} />
      {used !== undefined && (
        <span className={`meter meter--${tone ?? 'ok'}`} aria-hidden="true">
          <i style={{ width: `${Math.min(100, Math.max(0, used))}%` }} />
        </span>
      )}
      {hint && <span className="stat__hint">{hint}</span>}
    </>
  );
  return onClick ? (
    <button type="button" className="stat stat--btn" onClick={onClick} aria-label={`${label}. Ver o corregir`}>
      {body}
      <Icon name="chevronRight" size={16} className="stat__chev" />
    </button>
  ) : (
    <div className="stat">{body}</div>
  );
}

function QuickAction({ icon, label, onClick }: { icon: IconName; label: string; onClick: () => void }) {
  return (
    <button type="button" className="qa" onClick={onClick}>
      <span className="qa__icon" aria-hidden="true">
        <Icon name={icon} size={18} />
      </span>
      <span className="qa__label">{label}</span>
    </button>
  );
}

/** Comparación con el mes pasado, en palabras. Sin colores de alarma: gastar más no es un error. */
function Compare({ now, prev }: { now: number; prev: number }) {
  if (prev <= 0) return <span className="mstat__note">Sin compras el mes pasado a esta fecha.</span>;
  const diff = ((now - prev) / prev) * 100;
  if (Math.abs(diff) < 1) return <span className="mstat__note">Igual que el mes pasado a esta fecha.</span>;
  return (
    <span className="mstat__note">
      <Icon name={diff > 0 ? 'arrowUp' : 'arrowDown'} size={13} /> {Math.abs(Math.round(diff))} % {diff > 0 ? 'más' : 'menos'} que el mes pasado a esta fecha
    </span>
  );
}

function DueRow({ due, card, movements }: { due: PaymentDue; card: Card; movements: Movement[] }) {
  // Con diferidos, lo que hay que pagar cada mes es el mínimo; el total queda como dato.
  const min = minimumPayment(card, movements, due);
  const minCovered = !!min && min.amount > 0 && min.remaining === 0 && due.remaining > 0;
  const amount = min
    ? due.status === 'open'
      ? min.amount
      : min.remaining > 0
        ? min.remaining
        : null
    : due.status === 'open'
      ? null
      : due.remaining > 0
        ? due.remaining
        : null;
  return (
    <li>
      <a className="due" href={href({ name: 'cards', id: card.id })}>
        <span className="due__date">
          <span className="due__day tnum">{due.pay.getDate()}</span>
          <span className="due__month">{shortDate(due.pay).split(' ')[1]}</span>
        </span>
        <span className="due__text">
          <span className="due__name">{card.name}</span>
          <span className="due__sub">
            {min ? (
              <>
                {isLoan(card) ? 'Cuota del mes' : due.status === 'open' ? 'Mínimo (va en)' : 'Pago mínimo'} · {isLoan(card) ? 'debes' : 'total'} <Amount value={isLoan(card) ? currentBalance(card, movements) : due.status === 'open' ? due.statement : due.remaining} />
              </>
            ) : isLoan(card) ? (
              'Pago del crédito'
            ) : due.status === 'open' ? (
              'El extracto aún no sale'
            ) : (
              'Pago del extracto'
            )}
          </span>
        </span>
        <span className="due__end">
          {amount !== null && <Amount value={amount} className="due__amount" />}
          {minCovered ? <Tag tone="ok">{isLoan(card) ? 'Cuota pagada' : 'Mínimo pagado'}</Tag> : <DueTag due={due} />}
        </span>
      </a>
    </li>
  );
}

function MiniCard({ card, balance, due }: { card: Card; balance: number; due?: PaymentDue }) {
  const credit = card.kind === 'credit' && card.credit && !isLoan(card);
  const available = credit ? card.credit!.limit - balance : balance;
  const used = credit && card.credit!.limit > 0 ? Math.min(100, Math.max(0, (balance / card.credit!.limit) * 100)) : 0;
  return (
    <li>
      <a className="mini" href={href({ name: 'cards', id: card.id })}>
        <CardSwatch card={card} size="md" />
        <span className="mini__text">
          <span className="mini__name">{card.name}</span>
          <span className="mini__sub">
            {credit ? (
              <>
                <span className="tnum">{Math.round(used)} % usado</span>
                {due && ` · paga el ${shortDate(due.pay)}`}
              </>
            ) : isLoan(card) ? (
              <>Crédito{due && ` · paga el ${shortDate(due.pay)}`}</>
            ) : card.kind === 'cash' ? (
              'Efectivo'
            ) : (
              'Saldo'
            )}
          </span>
        </span>
        <span className="mini__end">
          <Amount value={available} className={`mini__value ${available < 0 && !isLoan(card) ? 'neg' : ''}`} />
          <span className="mini__label">{credit ? 'disponible' : isLoan(card) ? 'debes' : ''}</span>
        </span>
      </a>
    </li>
  );
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function longToday() {
  return new Date().toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });
}
