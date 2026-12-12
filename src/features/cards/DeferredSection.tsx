import { useState } from 'react';
import type { Card, Deferred } from '../../data/types';
import { Button, Tag } from '../../components/ui';
import { Field, MoneyInput } from '../../components/fields';
import { Icon } from '../../components/Icon';
import { ResponsiveSheet } from '../../components/Sheet';
import { monthLabel, nextOnDay, shortDate } from '../../lib/dates';
import { deferredInstallmentAt, deferredLastMonth, deferredLeft, livePlans, monthOf, type MinimumPayment } from '../../lib/finance';
import { cop } from '../../lib/money';
import { uid, useStore } from '../../store/useStore';
import { useUI } from '../../app/ui';

const monthName = (ym: string) => monthLabel(new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1));

/** Diferidos y rediferidos de una tarjeta de crédito: su cuota se suma al pago mínimo de cada mes. */
export function DeferredSection({ card }: { card: Card }) {
  const loan = card.credit?.type === 'loan';
  const [editing, setEditing] = useState<Deferred | 'new' | null>(null);
  const movements = useStore((s) => s.movements);
  const list = card.credit?.deferred ?? [];
  const live = livePlans(list, movements);
  const [now] = useState(() => new Date());
  const nextPay = nextOnDay(card.credit!.payDay, now);
  const month = monthOf(nextPay);

  const rows = live
    .map((d) => ({ d, left: deferredLeft(d, month), number: deferredInstallmentAt(d, month) }))
    .sort((a, b) => Number(b.left > 0) - Number(a.left > 0) || a.d.label.localeCompare(b.d.label));
  const monthly = rows.reduce((s, r) => s + (r.number !== null ? r.d.installment : 0), 0);

  function remove(d: Deferred) {
    const store = useStore.getState();
    store.setDeferred(
      card.id,
      list.filter((x) => x.id !== d.id),
    );
    useUI.getState().toast({
      text: `${d.label} eliminado`,
      action: { label: 'Deshacer', run: () => useStore.getState().setDeferred(card.id, list) },
    });
    setEditing(null);
  }

  return (
    <section className="deferred" aria-labelledby={`deferred-${card.id}`}>
      <div className="deferred__head">
        <h3 id={`deferred-${card.id}`}>{loan ? 'Cuotas' : 'Diferidos'}</h3>
        <button type="button" className="link-btn" onClick={() => setEditing('new')}>
          <Icon name="plus" size={15} /> Agregar
        </button>
      </div>

      {rows.length === 0 ? (
        <p className="muted small">
          {loan
            ? 'Agrega cada compra o préstamo con su cuota mensual: Durgo suma las cuotas que te tocan cada mes.'
            : 'Si tienes un rediferido o compras a cuotas fijas, agrégalos con la cuota que te cobra el banco: Durgo la suma al pago mínimo de cada mes.'}
        </p>
      ) : (
        <>
          {monthly > 0 && (
            <p className="deferred__sum small">
              En el pago del {shortDate(nextPay)} van <b className="tnum">{cop(monthly)}</b> en cuotas{loan ? '' : ' de diferidos'}.
            </p>
          )}
          <ul className="deferred__list">
            {rows.map(({ d, left, number }) => (
              <li key={d.id}>
                <button type="button" className={`dfr ${left === 0 ? 'is-done' : ''}`} onClick={() => setEditing(d)}>
                  <span className="dfr__text">
                    <span className="dfr__title">{d.label}</span>
                    <span className="dfr__sub tnum">
                      {left === 0
                        ? `Terminó en ${monthName(d.lastMonth)}`
                        : number === null
                          ? `Empieza más adelante · ${d.total} cuotas`
                          : `Cuota ${number} de ${d.total} · última en ${monthName(d.lastMonth)}`}
                    </span>
                  </span>
                  <span className="dfr__end">
                    {left === 0 ? <Tag tone="ok">Pagado</Tag> : <span className="dfr__amount tnum">{cop(d.installment)}/mes</span>}
                    <Icon name="chevronRight" size={16} className="muted" />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {editing && (
        <DeferredSheet
          card={card}
          nextPay={nextPay}
          deferred={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onRemove={editing === 'new' ? undefined : () => remove(editing)}
        />
      )}
    </section>
  );
}

function DeferredSheet({
  card,
  nextPay,
  deferred,
  onClose,
  onRemove,
}: {
  card: Card;
  nextPay: Date;
  deferred: Deferred | null;
  onClose: () => void;
  onRemove?: () => void;
}) {
  const loan = card.credit?.type === 'loan';
  const month = monthOf(nextPay);
  const [label, setLabel] = useState(deferred?.label ?? '');
  const [installment, setInstallment] = useState<number | null>(deferred?.installment ?? null);
  const [total, setTotal] = useState(deferred ? String(deferred.total) : '');
  const [left, setLeft] = useState(deferred ? String(deferredLeft(deferred, month)) : '');
  const [errors, setErrors] = useState<Record<string, string>>({});

  function save() {
    const t = Number(total);
    const l = Number(left);
    const e: Record<string, string> = {};
    if (!installment || installment <= 0) e.installment = 'Escribe la cuota que te cobra el banco cada mes.';
    if (!Number.isInteger(t) || t < 1 || t > 120) e.total = 'Entre 1 y 120 cuotas.';
    if (!Number.isInteger(l) || l < 0) e.left = 'Escribe cuántas cuotas te faltan.';
    else if (!e.total && l > t) e.left = `No pueden faltar más de ${t} cuotas.`;
    setErrors(e);
    if (Object.keys(e).length) return;

    // 0 cuotas = ya terminó: la última fue el mes anterior al próximo pago.
    const lastMonth = l === 0 ? deferredLastMonth(new Date(nextPay.getFullYear(), nextPay.getMonth() - 1, 1), 1) : deferredLastMonth(nextPay, l);
    const item: Deferred = {
      ...deferred,
      id: deferred?.id ?? uid(),
      label: label.trim() || (loan ? 'Compra a cuotas' : 'Diferido'),
      installment: installment!,
      total: t,
      lastMonth,
    };
    const list = card.credit?.deferred ?? [];
    useStore.getState().setDeferred(card.id, deferred ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item]);
    useUI.getState().toast({ text: deferred ? `${item.label} actualizado` : `${item.label} agregado a ${card.name}` });
    onClose();
  }

  return (
    <ResponsiveSheet
      open
      onClose={onClose}
      title={deferred ? (loan ? 'Editar cuota' : 'Editar diferido') : loan ? 'Agregar compra o préstamo' : 'Agregar diferido'}
      subtitle={card.name}
      footer={
        <>
          {onRemove ? (
            <Button variant="secondary" onClick={onRemove}>
              Eliminar
            </Button>
          ) : (
            <Button variant="secondary" onClick={onClose}>
              Cancelar
            </Button>
          )}
          <Button onClick={save}>Guardar</Button>
        </>
      }
    >
      <form
        className="form"
        onSubmit={(ev) => {
          ev.preventDefault();
          save();
        }}
      >
        <Field
          label="Nombre"
          hint={
            loan
              ? 'Para reconocerla, p. ej. «Celular» o «Desembolso marzo».'
              : 'Para reconocerlo, p. ej. «Rediferido marzo» o «Portátil a 24 cuotas».'
          }
        >
          {(id) => (
            <input
              id={id}
              className="input"
              maxLength={40}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder={loan ? 'Celular' : 'Rediferido'}
            />
          )}
        </Field>
        <Field
          label="Cuota mensual"
          error={errors.installment}
          hint={
            loan
              ? 'La que te cobra cada mes por esta compra (con intereses).'
              : 'La que sale en tu extracto para este diferido (capital + intereses).'
          }
        >
          {(id) => <MoneyInput id={id} value={installment} onChange={setInstallment} />}
        </Field>
        <div className="form__row">
          <Field label="Cuotas en total" error={errors.total} className="grow">
            {(id) => (
              <input
                id={id}
                className="input tnum"
                inputMode="numeric"
                value={total}
                onChange={(e) => setTotal(e.target.value.replace(/\D/g, ''))}
                placeholder="24"
              />
            )}
          </Field>
          <Field label="Cuotas que faltan" error={errors.left} className="grow">
            {(id) => (
              <input
                id={id}
                className="input tnum"
                inputMode="numeric"
                value={left}
                onChange={(e) => setLeft(e.target.value.replace(/\D/g, ''))}
                placeholder="18"
              />
            )}
          </Field>
        </div>
        <p className="muted small">
          Cuenta la del pago del <b>{shortDate(nextPay)}</b>. Durgo descuenta una cada mes y deja de sumarla cuando termina.
        </p>
        <button type="submit" hidden />
      </form>
    </ResponsiveSheet>
  );
}

/** Pago mínimo (cuando hay diferidos) junto al pago total del extracto. */
export function MinimumLine({ min, open, loan = false }: { min: MinimumPayment; open: boolean; loan?: boolean }) {
  const parts = loan ? [`cuotas ${cop(min.deferred)}`] : [`diferidos ${cop(min.deferred)}`, `compras ${cop(min.purchases)}`];
  if (min.fee > 0) parts.push(`cuota de manejo ${cop(min.fee)}`);
  return (
    <p className={`min-line ${min.remaining === 0 ? 'min-line--ok' : ''}`}>
      <span>
        {loan ? 'Cuota del mes' : 'Pago mínimo'}
        {open ? ' (va en)' : ''}: <b className="amt tnum">{cop(min.amount)}</b>
        {min.remaining === 0 && min.amount > 0 ? ' · cubierto' : min.remaining < min.amount ? ` · falta ${cop(min.remaining)}` : ''}
      </span>
      <span className="min-line__parts tnum">{parts.join(' + ')}</span>
    </p>
  );
}
