import { useMemo, useState } from 'react';
import type { Card, Movement, Recurring } from '../../data/types';
import { Amount, Section } from '../../components/Page';
import { MovementIcon } from '../../components/CategoryIcon';
import { Icon } from '../../components/Icon';
import { IconButton, Tag } from '../../components/ui';
import { fromISO, shortDate, today } from '../../lib/dates';
import { monthlyTotal, nextCharge, occurrenceId } from '../../lib/recurring';
import { useStore } from '../../store/useStore';
import { useUI } from '../../app/ui';

/** Suscripciones: lo que se cobra solo cada mes, con su próximo cobro. */
export function SubscriptionsSection({ cards, movements }: { cards: Card[]; movements: Movement[] }) {
  const list = useStore((s) => s.recurring);
  const [now] = useState(today);
  const items = useMemo(
    () =>
      list
        .filter((r) => cards.some((c) => c.id === r.cardId))
        .map((r) => ({ r, next: nextCharge(r, now) }))
        .sort((a, b) => Number(b.r.active) - Number(a.r.active) || (a.next ?? '').localeCompare(b.next ?? '')),
    [list, cards, now],
  );
  if (!items.length) return null;

  const total = monthlyTotal(items.map((i) => i.r));
  return (
    <Section
      title="Suscripciones"
      action={
        <span className="muted small">
          Al mes <Amount value={total} />
        </span>
      }
    >
      <ul className="subs">
        {items.map(({ r, next }) => (
          <SubRow key={r.id} r={r} next={next} card={cards.find((c) => c.id === r.cardId)!} movements={movements} />
        ))}
      </ul>
    </Section>
  );
}

function SubRow({ r, next, card, movements }: { r: Recurring; next: string | null; card: Card; movements: Movement[] }) {
  const ui = useUI();
  const name = r.description || 'Suscripción';

  // Editar abre el cobro más reciente: lo que cambies ahí sigue en los próximos meses.
  const latest = movements.find((m) => m.id === occurrenceId(r.id, r.throughMonth)) ?? movements.find((m) => m.id === r.firstMovementId) ?? null;

  const togglePause = () => {
    const st = useStore.getState();
    st.updateRecurring(r.id, { ...r, active: !r.active });
    const created = r.active ? [] : useStore.getState().runRecurring();
    ui.toast({
      text: r.active ? `${name} en pausa: no se registrará más` : `${name} se registrará otra vez cada mes`,
      action: {
        label: 'Deshacer',
        run: () => {
          created.forEach((id) => useStore.getState().removeMovement(id));
          useStore.getState().updateRecurring(r.id, r);
        },
      },
    });
  };

  const remove = () => {
    const gone = useStore.getState().removeRecurring(r.id);
    if (!gone) return;
    ui.toast({
      text: `Quitaste ${name}. Los cobros ya registrados se quedan.`,
      action: { label: 'Deshacer', run: () => useStore.getState().restoreRecurring(gone) },
    });
  };

  return (
    <li className={`sub ${r.active ? '' : 'is-paused'}`}>
      <button type="button" className="sub__main" onClick={() => latest && ui.openMovement({ movement: latest })} disabled={!latest}>
        <MovementIcon m={{ kind: 'expense', category: r.category, description: r.description }} size={36} />
        <span className="sub__text">
          <b>{name}</b>
          <span className="muted small">
            {next ? `Cobra el ${shortDate(fromISO(next))}` : `Día ${r.day} de cada mes`} · {card.name}
          </span>
        </span>
        <span className="sub__end">
          <Amount value={r.amount} />
          {!r.active && <Tag>En pausa</Tag>}
        </span>
      </button>
      <IconButton label={r.active ? `Pausar ${name}` : `Reanudar ${name}`} onClick={togglePause}>
        <Icon name={r.active ? 'pause' : 'repeat'} size={18} />
      </IconButton>
      <IconButton label={`Quitar ${name}`} onClick={remove}>
        <Icon name="trash" size={18} />
      </IconButton>
    </li>
  );
}
