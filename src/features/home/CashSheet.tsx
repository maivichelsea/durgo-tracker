import { useState, type FormEvent } from 'react';
import { Button } from '../../components/ui';
import { Field, MoneyInput } from '../../components/fields';
import { Icon } from '../../components/Icon';
import { ResponsiveSheet } from '../../components/Sheet';
import { Amount } from '../../components/Page';
import { currentBalance } from '../../lib/finance';
import { cop } from '../../lib/money';
import { sortedCards, useStore } from '../../store/useStore';
import { go } from '../../app/router';
import { useUI } from '../../app/ui';

const MAX = 10_000_000_000;

/** Efectivo: un saldo aparte (no es una tarjeta). Aquí se corrige lo que tienes en la mano. */
export function CashSheet() {
  const open = useUI((s) => s.cashOpen);
  const setOpen = useUI((s) => s.setCash);
  if (!open) return null;
  return <CashSheetBody onClose={() => setOpen(false)} />;
}

function CashSheetBody({ onClose }: { onClose: () => void }) {
  const cards = useStore((s) => s.cards);
  const movements = useStore((s) => s.movements);
  const toast = useUI((s) => s.toast);
  const cash = sortedCards(cards).filter((c) => c.kind === 'cash');
  const total = cash.reduce((s, c) => s + currentBalance(c, movements), 0);
  const [value, setValue] = useState<number | null>(total);
  const [error, setError] = useState('');

  function submit(e: FormEvent) {
    e.preventDefault();
    if (value === null) return setError('Escribe cuánto efectivo tienes (puede ser 0).');
    if (value > MAX) return setError('El valor es demasiado alto. Revisa los ceros.');
    const store = useStore.getState();
    const id = store.ensureCash();
    const main = useStore.getState().cards.find((c) => c.id === id)!;
    // Si hubiera varias cuentas de efectivo (versiones anteriores), la diferencia va a la primera.
    const others = total - (cash.length ? currentBalance(main, movements) : 0);
    const target = value - others;
    if (Math.round(target - currentBalance(main, useStore.getState().movements)) !== 0) {
      // Queda como "Ajuste de saldo" en sus movimientos: no se reescribe el historial.
      store.updateCard(id, {
        kind: main.kind,
        name: main.name,
        issuer: main.issuer,
        last4: main.last4,
        photo: main.photo,
        color: main.color,
        credit: main.credit,
        fee: main.fee,
        remindDays: main.remindDays,
        balance: target,
      });
      toast({ text: `Efectivo actualizado a ${cop(value)}` });
    }
    onClose();
  }

  const cashId = cash[0]?.id;

  return (
    <ResponsiveSheet
      open
      onClose={onClose}
      title="Efectivo"
      subtitle="El dinero que tienes en la mano. No es una tarjeta: es un saldo aparte."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" form="cash-form">
            Guardar
          </Button>
        </>
      }
    >
      <form id="cash-form" className="form" onSubmit={submit} noValidate>
        <div className="cash-now">
          <span className="cash-now__label">Tienes ahora</span>
          <Amount value={total} className="cash-now__value" />
        </div>

        <Field
          label="¿Cuánto tienes realmente?"
          error={error}
          hint="Si no coincide, lo corregimos con un ajuste. Para gastos, ingresos o retiros usa Registrar y elige Efectivo."
        >
          {(id) => (
            <MoneyInput
              id={id}
              size="lg"
              data-autofocus
              value={value}
              onChange={(v) => {
                setValue(v);
                setError('');
              }}
            />
          )}
        </Field>

        {cashId && (
          <button
            type="button"
            className="link-btn cash-link"
            onClick={() => {
              onClose();
              go({ name: 'movements', cardId: cashId });
            }}
          >
            <Icon name="list" size={16} />
            Ver movimientos del efectivo
          </button>
        )}
      </form>
    </ResponsiveSheet>
  );
}
