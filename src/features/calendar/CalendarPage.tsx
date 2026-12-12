import { useMemo, useState } from 'react';
import type { Card, Movement } from '../../data/types';
import { Button, IconButton } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { Amount, EmptyState, PageHead } from '../../components/Page';
import { addDays, dayLabel, fromISO, monthLabel, prevOnDay, shortDate, toISO, today } from '../../lib/dates';
import { cycleSpend, isLoan, minimumPayment, monthEvents, openDue, type CalendarEvent } from '../../lib/finance';
import { downloadCalendar } from '../../lib/ics';
import { sortedCards, useStore } from '../../store/useStore';
import { href } from '../../app/router';
import { useUI } from '../../app/ui';
import { CardSwatch } from '../movements/MovementSheet';
import { DueTag } from '../cards/DueTag';

const WEEK = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const WEEK_LONG = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];

export function CalendarPage() {
  const rawCards = useStore((s) => s.cards);
  const movements = useStore((s) => s.movements);
  const openCard = useUI((s) => s.openCard);
  const cards = useMemo(() => sortedCards(rawCards), [rawCards]);
  const credit = cards.filter((c) => c.kind === 'credit' && c.credit);

  const [now] = useState(() => new Date());
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const [day, setDay] = useState<string | null>(null);
  const shift = (d: number) => {
    const t = new Date(ym.y, ym.m + d, 1);
    setYm({ y: t.getFullYear(), m: t.getMonth() });
    setDay(null);
  };
  const isThisMonth = ym.y === now.getFullYear() && ym.m === now.getMonth();

  const events = useMemo(() => {
    // Solo fechas de pago: los cortes no se muestran.
    return monthEvents(credit, movements, ym.y, ym.m).filter((e) => e.type === 'pay');
  }, [credit, movements, ym]);

  const byDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const e of events) map.set(e.date, [...(map.get(e.date) ?? []), e]);
    return map;
  }, [events]);

  // Cuadrícula de lunes a domingo.
  const first = new Date(ym.y, ym.m, 1);
  const lead = (first.getDay() + 6) % 7;
  const days = new Date(ym.y, ym.m + 1, 0).getDate();
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => toISO(new Date(ym.y, ym.m, i + 1)))];
  while (cells.length % 7) cells.push(null);

  const listed = day ? events.filter((e) => e.date === day) : events;
  const todayIso = today();

  if (!credit.length) {
    return (
      <div className="page page--narrow">
        <PageHead title="Calendario" />
        <EmptyState
          icon={<Icon name="calendar" size={28} strokeWidth={1.5} />}
          title="Sin fechas de pago"
          action={
            <Button size="sm" onClick={() => openCard()}>
              Agregar tarjeta de crédito
            </Button>
          }
        >
          Cuando agregues una tarjeta de crédito o un crédito (Addi, Sistecrédito, Brilla…), aquí verás su fecha de pago de cada mes.
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="page">
      <PageHead title="Calendario" subtitle="Fechas de pago de tus tarjetas de crédito y créditos." />

      <div className="cal-layout">
        <section className="cal" aria-label={`Calendario de ${monthLabel(first)}`}>
          <div className="cal__nav">
            <IconButton label="Mes anterior" onClick={() => shift(-1)}>
              <Icon name="chevronLeft" />
            </IconButton>
            <h2 className="cal__title">{monthLabel(first)}</h2>
            <IconButton label="Mes siguiente" onClick={() => shift(1)}>
              <Icon name="chevronRight" />
            </IconButton>
            {!isThisMonth && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setYm({ y: now.getFullYear(), m: now.getMonth() });
                  setDay(null);
                }}
              >
                Hoy
              </Button>
            )}
          </div>

          <div className="cal__grid" role="grid">
            {WEEK.map((w, i) => (
              <span key={i} className="cal__wd" role="columnheader" aria-label={WEEK_LONG[i]}>
                {w}
              </span>
            ))}
            {cells.map((iso, i) => {
              if (!iso) return <span key={i} className="cal__cell is-empty" aria-hidden="true" />;
              const evs = byDate.get(iso) ?? [];
              const label = `${dayLabel(iso)}${evs.length ? `: ${evs.map((e) => `pago ${cardName(cards, e.cardId)}`).join(', ')}` : ''}`;
              return (
                <button
                  key={iso}
                  type="button"
                  role="gridcell"
                  className={`cal__cell ${iso === todayIso ? 'is-today' : ''} ${iso === day ? 'is-on' : ''} ${evs.length ? 'has-events' : ''}`}
                  aria-label={label}
                  aria-pressed={iso === day}
                  onClick={() => setDay(iso === day ? null : iso)}
                  disabled={!evs.length}
                >
                  <span className="cal__num tnum">{Number(iso.slice(8))}</span>
                  <span className="cal__marks" aria-hidden="true">
                    {evs.map((e, k) => (
                      <i key={k} className={`mark mark--${e.type} ${e.type === 'pay' ? `mark--${e.due.status}` : ''}`} />
                    ))}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="cal__legend" aria-hidden="true">
            <span>
              <i className="mark mark--pay mark--pending" /> Pago pendiente
            </span>
            <span>
              <i className="mark mark--pay mark--paid" /> Pagado
            </span>
          </div>
        </section>

        <section className="cal-list" aria-label="Fechas del mes">
          <NextEstimates cards={credit} movements={movements} now={now} />

          <div className="section__head">
            <h2>{day ? dayLabel(day) : 'Este mes'}</h2>
            {day && (
              <button type="button" className="link-btn" onClick={() => setDay(null)}>
                Ver todo el mes
              </button>
            )}
          </div>
          {listed.length === 0 ? (
            <p className="muted small">No hay fechas este mes.</p>
          ) : (
            <ul className="events">
              {listed.map((e, i) => (
                <EventRow key={i} e={e} card={cards.find((c) => c.id === e.cardId)!} movements={movements} />
              ))}
            </ul>
          )}

          <div className="cal-export">
            <p className="muted small">Lleva estas fechas a tu calendario (Google, Apple u Outlook) con un aviso antes del pago:</p>
            <div className="cal-export__btns">
              {credit.map((c) => (
                <Button key={c.id} variant="secondary" size="sm" onClick={() => downloadCalendar(c)}>
                  <Icon name="download" size={15} />
                  {c.name}
                </Button>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

/**
 * Lo que llevas en el ciclo de cada tarjeta y el mínimo estimado del pago que le corresponde,
 * aunque el corte aún no llegue. Se ve en cualquier mes del calendario.
 */
function NextEstimates({ cards, movements, now }: { cards: Card[]; movements: Movement[]; now: Date }) {
  const rows = cards
    .filter((c) => !isLoan(c))
    .flatMap((card) => {
      const due = openDue(card, movements, now);
      if (!due) return [];
      const start = addDays(prevOnDay(card.credit!.cutDay, due.cut), 1);
      const spent = cycleSpend(card.id, movements, start, due.cut);
      return [{ card, due, spent, min: minimumPayment(card, movements, due) }];
    })
    .sort((a, b) => a.due.pay.getTime() - b.due.pay.getTime());
  if (!rows.length) return null;
  return (
    <div className="next-est">
      <div className="section__head">
        <h2>Próximo pago (estimado)</h2>
      </div>
      <ul className="events">
        {rows.map(({ card, due, spent, min }) => (
          <li key={card.id}>
            <a className="event" href={href({ name: 'cards', id: card.id })}>
              <span className="event__date">
                <span className="tnum">{due.pay.getDate()}</span>
                <span className="event__mon">{shortDate(due.pay).split(' ')[1]}</span>
              </span>
              <CardSwatch card={card} />
              <span className="event__text">
                <span className="event__title">{card.name}</span>
              </span>
              <span className="next-est__amt">
                <span className="muted small">Mínimo</span>
                <Amount value={min?.amount ?? spent} />
              </span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

const cardName = (cards: Card[], id: string) => cards.find((c) => c.id === id)?.name ?? '';

function EventRow({ e, card, movements }: { e: CalendarEvent; card: Card; movements: Movement[] }) {
  const d = fromISO(e.date);
  const min = e.type === 'pay' ? minimumPayment(card, movements, e.due) : null;
  return (
    <li>
      <a className="event" href={href({ name: 'cards', id: card.id })}>
        <span className="event__date">
          <span className="tnum">{d.getDate()}</span>
        </span>
        <CardSwatch card={card} />
        <span className="event__text">
          <span className="event__title">
            {card.credit?.type === 'loan' ? 'Cuota' : 'Pago límite'} · {card.name}
          </span>
          <span className="event__sub">
            {e.type === 'cut' ? null : min ? (
              <>
                {card.credit?.type === 'loan' ? 'Cuota' : e.due.status === 'open' ? 'Mínimo (va en)' : 'Mínimo'} <Amount value={min.amount} />
                {min.remaining > 0 && min.remaining < min.amount && (
                  <>
                    {' '}
                    · falta <Amount value={min.remaining} />
                  </>
                )}
                {' '}· total <Amount value={e.due.statement} />
              </>
            ) : e.due.status === 'open' ? (
              'El extracto aún no sale'
            ) : e.due.status === 'unknown' ? (
              'Antes de que registraras la tarjeta'
            ) : e.due.statement > 0 ? (
              <>
                Extracto <Amount value={e.due.statement} />
                {e.due.remaining > 0 && e.due.paid > 0 && (
                  <>
                    {' '}
                    · falta <Amount value={e.due.remaining} />
                  </>
                )}
              </>
            ) : (
              'Sin saldo para pagar'
            )}
          </span>
        </span>
        {e.type === 'pay' && <DueTag due={e.due} short />}
      </a>
    </li>
  );
}
