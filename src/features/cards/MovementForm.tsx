import { useState, type FormEvent } from 'react';
import type { Card, Movement, MovementKind } from '../../data/types';
import { Button, Segmented } from '../../components/ui';
import { Field, MoneyInput } from '../../components/fields';
import { Icon } from '../../components/Icon';
import { ResponsiveSheet } from '../../components/Sheet';
import { today } from '../../lib/dates';
import { useStore } from '../../store/useStore';

interface Props {
  card: Card;
  /** Movimiento a editar; null = nuevo. */
  movement: Movement | null;
  onClose: () => void;
}

const movementKinds = (card: Pick<Card, 'kind'>): { value: MovementKind; label: string }[] =>
  card.kind === 'credit'
    ? [
        { value: 'expense', label: 'Compra' },
        { value: 'payment', label: 'Pago' },
      ]
    : [
        { value: 'expense', label: 'Gasto' },
        { value: 'income', label: 'Ingreso' },
      ];

export function MovementForm({ card, movement, onClose }: Props) {
  const add = useStore((s) => s.addMovement);
  const update = useStore((s) => s.updateMovement);
  const remove = useStore((s) => s.removeMovement);
  const kinds = movementKinds(card);
  const [kind, setKind] = useState<MovementKind>(
    movement && kinds.some((k) => k.value === movement.kind) ? movement.kind : 'expense',
  );
  const [amount, setAmount] = useState<number | null>(movement?.amount ?? null);
  const [description, setDescription] = useState(movement?.description ?? '');
  const [date, setDate] = useState(movement?.date ?? today());
  const [error, setError] = useState<string | null>(null);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!amount) {
      setError('Escribe el valor.');
      return;
    }
    const input = { cardId: card.id, kind, amount, description: description.trim(), date: date || today() };
    if (movement) update(movement.id, input);
    else add(input);
    onClose();
  }

  const placeholder = kind === 'payment' ? 'Pago desde cuenta de ahorros' : kind === 'income' ? 'Nómina, transferencia…' : 'Mercado, gasolina…';

  return (
    <ResponsiveSheet
      open
      onClose={onClose}
      title={movement ? 'Editar movimiento' : 'Nuevo movimiento'}
      subtitle={`${card.name}${card.last4 && card.kind !== 'cash' ? ` •••• ${card.last4}` : ''}`}
      footer={
        <>
          {movement && (
            <Button
              variant="danger"
              className="foot-left"
              onClick={() => {
                remove(movement.id);
                onClose();
              }}
            >
              <Icon name="trash" size={16} />
              Eliminar
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" form="movement-form">
            {movement ? 'Guardar' : 'Agregar'}
          </Button>
        </>
      }
    >
      <form id="movement-form" className="form" onSubmit={submit} noValidate>
        <Segmented label="Tipo de movimiento" className="seg--block" options={kinds} value={kind} onChange={setKind} />
        <Field label="Valor" error={error}>
          {(id) => (
            <MoneyInput
              id={id}
              size="lg"
              data-autofocus
              value={amount}
              onChange={(v) => {
                setAmount(v);
                setError(null);
              }}
            />
          )}
        </Field>
        <Field label="Descripción">
          {(id) => (
            <input id={id} className="input" placeholder={placeholder} value={description} onChange={(e) => setDescription(e.target.value)} />
          )}
        </Field>
        <Field label="Fecha">
          {(id) => <input id={id} type="date" className="input" value={date} max="2100-12-31" onChange={(e) => setDate(e.target.value)} />}
        </Field>
      </form>
    </ResponsiveSheet>
  );
}
