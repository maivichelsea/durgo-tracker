import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { Card, MovementKind } from '../../data/types';
import { Button } from '../../components/ui';
import { Field, MoneyInput } from '../../components/fields';
import { Icon } from '../../components/Icon';
import { ResponsiveSheet } from '../../components/Sheet';
import { addDays, shortDate, toISO, today } from '../../lib/dates';
import { currentBalance, firstInstallmentPay, isLoan, kindLabel, movementDelta, typeLabel } from '../../lib/finance';
import { cop } from '../../lib/money';
import { cashDraft, CASH_DRAFT_ID, sortedCards, uid, useStore, type MovementInput } from '../../store/useStore';
import { lastCard, rememberCard, useUI, type MovementSheetState } from '../../app/ui';
import { categoriesFor, type Category } from '../../data/categories';
import { isSubscriptionCategory, recurringOf } from '../../lib/recurring';
import { LenderLogo } from '../../components/LenderLogo';
import { lenderFor } from '../../data/lenders';
import { detectService, POPULAR_SERVICES, SERVICES } from '../../data/services';
import { CategoryBadge, ServiceLogo } from '../../components/CategoryIcon';
import { skin } from '../cards/meta';

const MAX = 10_000_000_000;

/** Los tres tipos que se ofrecen. 'legacy' = un movimiento antiguo (pago, ajuste…) que se edita tal cual. */
type UIType = 'expense' | 'in' | 'transfer' | 'legacy';

/** Hoja global para registrar o editar un movimiento. */
/** Cuotas que ofrecen los bancos y los créditos de consumo. */
const INSTALLMENTS = [1, 2, 3, 4, 5, 6, 9, 10, 12, 18, 24, 36, 48];

export function MovementSheet() {
  const state = useUI((s) => s.movementSheet);
  const close = useUI((s) => s.closeMovement);
  if (!state) return null;
  // Se monta de nuevo cada vez para empezar con el borrador limpio.
  return <MovementSheetBody key={'movement' in state ? state.movement.id : 'new'} state={state} onClose={close} />;
}

function uiTypeOf(kind: MovementKind | undefined): UIType {
  if (kind === 'income' || kind === 'refund') return 'in';
  if (kind === 'transfer' || kind === 'payment') return 'transfer';
  return 'expense';
}

function MovementSheetBody({ state, onClose }: { state: MovementSheetState; onClose: () => void }) {
  const rawCards = useStore((s) => s.cards);
  const movements = useStore((s) => s.movements);
  const custom = useStore((s) => s.categories);
  const recurringList = useStore((s) => s.recurring);
  const openCategory = useUI((s) => s.openCategory);
  const toast = useUI((s) => s.toast);
  // El efectivo siempre se puede elegir: si aún no tiene cuenta, se crea al guardar.
  const cards = useMemo(() => {
    const list = sortedCards(rawCards);
    const real = list.filter((c) => c.kind !== 'cash');
    const cash = list.filter((c) => c.kind === 'cash');
    return [...real, ...(cash.length ? cash : real.length ? [cashDraft()] : [])];
  }, [rawCards]);
  const accounts = cards.filter((c) => c.kind !== 'credit');

  const editing = 'movement' in state ? state.movement : null;
  // Si se edita una parte de una transferencia, se carga la transferencia completa.
  const group = editing?.linkId ? movements.filter((m) => m.linkId === editing.linkId) : editing ? [editing] : [];
  const outLeg = group.find((m) => m.kind === 'transfer' && m.amount < 0);
  const inLeg = group.find((m) => m.kind === 'transfer' && m.amount > 0);
  const feeLeg = group.find((m) => m.kind === 'expense' && m.linkId);
  const isTransferEdit = !!(outLeg && inLeg);
  // Pagos sueltos, ajustes y abonos antiguos se editan con su tipo original.
  const legacyKind: MovementKind | null =
    editing && !isTransferEdit && (editing.kind === 'payment' || editing.kind === 'adjust' || editing.kind === 'transfer' || (editing.kind === 'income' && cards.find((c) => c.id === editing.cardId)?.kind === 'credit'))
      ? editing.kind
      : null;

  const requestedKind = editing?.kind ?? ('kind' in state ? state.kind : undefined);
  const [type, setType] = useState<UIType>(legacyKind ? 'legacy' : isTransferEdit ? 'transfer' : uiTypeOf(requestedKind));

  // Tarjeta inicial: la pedida, o la última usada; ingresos y transferencias salen de una cuenta.
  const preferAccount = (type === 'in' || type === 'transfer') && accounts.length > 0;
  const pool = preferAccount ? accounts : cards;
  const asked = 'cardId' in state ? state.cardId : undefined;
  const initialCard = (isTransferEdit ? outLeg!.cardId : editing?.cardId) || asked || pool.find((c) => c.id === lastCard())?.id || pool[0]?.id || '';
  const askedTo = 'toId' in state ? state.toId : undefined;

  const [cardId, setCardId] = useState(initialCard);
  const [toId, setToId] = useState(isTransferEdit ? inLeg!.cardId : (askedTo ?? ''));
  // Un retiro es una transferencia hacia efectivo (con o sin comisión).
  // (Un avance con comisión hacia una cuenta no es retiro: el destino lo decide.)
  const initialAtm = isTransferEdit && cards.find((c) => c.id === inLeg!.cardId)?.kind === 'cash';
  const [atm, setAtm] = useState(initialAtm);
  const [fee, setFee] = useState<number | null>(feeLeg?.amount ?? null);
  const [amount, setAmount] = useState<number | null>(isTransferEdit ? Math.abs(outLeg!.amount) : editing ? Math.abs(editing.amount) : null);
  const [adjustUp] = useState(editing ? editing.amount >= 0 : true);
  const [description, setDescription] = useState((isTransferEdit ? outLeg!.description : editing?.description) ?? '');
  const [date, setDate] = useState(editing?.date ?? today());
  // Cuotas de una compra con tarjeta o crédito (el plan vive en la tarjeta: ver setInstallments).
  const prevInstallments = editing ? (rawCards.flatMap((c) => c.credit?.deferred ?? []).find((d) => d.movementId === editing.id)?.total ?? 1) : 1;
  const [installments, setInstallments] = useState(prevInstallments);
  // Suscripción: el gasto se repite solo cada mes el mismo día.
  const existingRec = editing ? recurringOf(editing, recurringList) : null;
  const [repeatChoice, setRepeat] = useState<boolean | null>(null);
  const [category, setCategory] = useState<string | null>(isTransferEdit ? null : (editing?.category ?? null));
  // Si la persona ya eligió categoría, no se cambia sola al escribir la descripción.
  const [categoryTouched, setCategoryTouched] = useState(!!editing?.category);
  const [allCategories, setAllCategories] = useState(false);
  const [allServices, setAllServices] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirmDelete, setConfirmDelete] = useState(false);

  const card = cards.find((c) => c.id === cardId) ?? null;
  const pickedCard = card;
  const withInstallments = type === 'expense' && card?.kind === 'credit' && !!card.credit;
  const cash = cards.find((c) => c.kind === 'cash' && c.id !== cardId) ?? null;
  // Avance: sale de una tarjeta de crédito y llega como saldo a una cuenta (no es ingreso). Puede tener comisión.
  const advance = type === 'transfer' && card?.kind === 'credit' && !isLoan(card);
  const destinations = advance ? cards.filter((c) => c.id !== cardId && c.kind !== 'credit') : cards.filter((c) => c.id !== cardId);
  const to = atm ? cash : (destinations.find((c) => c.id === toId) ?? (advance && !toId ? (destinations.find((c) => c.kind !== 'cash') ?? null) : null));
  const withFee = type === 'transfer' && (atm || advance);

  /** Tipo real que se guarda. Un ingreso en tarjeta de crédito es una devolución o reembolso. */
  const kind: MovementKind = type === 'legacy' ? legacyKind! : type === 'in' ? (card?.kind === 'credit' ? 'refund' : 'income') : type;

  const categories = card && type !== 'transfer' ? categoriesFor(kind, card.kind === 'credit', custom) : [];
  const validCategory = categories.some((c) => c.id === category) ? category : null;
  const isSub = type === 'expense' && isSubscriptionCategory(validCategory, custom);
  const showRepeat = type === 'expense' && (isSub || !!existingRec);
  const repeat = showRepeat && (repeatChoice ?? (existingRec ? existingRec.active : !editing && isSub));
  const repeatDay = Number(date.slice(8, 10)) || 1;

  // Las categorías más usadas primero; las demás detrás de "Ver todas".
  const uses = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of movements) if (m.category) map.set(m.category, (map.get(m.category) ?? 0) + 1);
    return map;
  }, [movements]);
  // Más usadas primero; a igual uso, las propias primero (vienen antes en la lista).
  const ordered = [...categories].sort((a, b) => (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0));
  const SHOWN = 6;
  const visible: Category[] = allCategories || ordered.length <= SHOWN + 1 ? ordered : ordered.slice(0, SHOWN);
  if (validCategory && !visible.some((c) => c.id === validCategory)) visible.push(ordered.find((c) => c.id === validCategory)!);

  function pickType(t: UIType) {
    setType(t);
    setErrors({});
    // Transferencia: lo normal es que salga de una cuenta; si la tarjeta actual es de crédito, proponer una cuenta.
    if (t === 'transfer' && card?.kind === 'credit' && accounts.length && !editing) {
      if (!toId) setToId(card.id);
      setCardId(accounts.find((a) => a.id === lastCard())?.id ?? accounts[0].id);
    }
  }

  function pickCategory(id: string) {
    setCategory(id === validCategory ? null : id);
    setCategoryTouched(true);
  }

  function onDescription(v: string) {
    setDescription(v);
    if (!categoryTouched && categories.some((c) => c.id === 'subscriptions') && detectService(v)) setCategory('subscriptions');
  }

  // Saldo sin contar lo que se está editando (para advertencias).
  const balanceOf = (c: Card) => currentBalance(c, movements) - group.filter((m) => m.cardId === c.id).reduce((s, m) => s + movementDelta(c, m), 0);

  // Advertencias (no bloquean): ayudan a notar errores de digitación.
  const warning = (() => {
    if (!card || !amount) return null;
    const bal = balanceOf(card);
    const out = amount + (withFee ? (fee ?? 0) : 0);
    if (card.kind === 'credit' && card.credit && card.credit.limit > 0) {
      const available = card.credit.limit - bal;
      if ((type === 'expense' || type === 'transfer') && out > available) return `Supera tu cupo disponible (${cop(Math.max(0, available))}).`;
    } else if (card.kind !== 'credit' && (type === 'expense' || type === 'transfer') && out > bal) {
      return `Es más que el saldo de ${card.name} (${cop(bal)}).`;
    }
    if (type === 'transfer' && to?.kind === 'credit') {
      const debt = balanceOf(to);
      if (amount > debt) return `Es más de lo que debes en ${to.name} (${cop(Math.max(0, debt))}); quedará saldo a favor.`;
    }
    return null;
  })();

  function validate() {
    const e: Record<string, string> = {};
    if (!card) e.card = 'Elige una tarjeta o cuenta.';
    if (type === 'transfer' && !atm && !to) e.to = 'Elige a dónde va el dinero.';
    if (!amount) e.amount = 'Escribe el valor.';
    else if (amount > MAX) e.amount = 'El valor es demasiado alto. Revisa los ceros.';
    if (withFee && fee && fee > MAX) e.fee = 'La comisión es demasiado alta.';
    const max = toISO(addDays(new Date(), 366));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < '2000-01-01' || date > max) e.date = 'Elige una fecha válida (hasta un año adelante).';
    setErrors(e);
    return !Object.keys(e).length;
  }

  /** El efectivo provisional se vuelve una cuenta real en el momento de guardar. */
  function resolve(c: Card): Card {
    if (c.id !== CASH_DRAFT_ID) return c;
    const id = useStore.getState().ensureCash();
    return useStore.getState().cards.find((x) => x.id === id)!;
  }

  /** Crea las partes de una transferencia y devuelve el id de una (borrarla borra todas). */
  function createTransfer(from: Card, amountValue: number): { firstId: string; text: string } {
    const store = useStore.getState();
    const dest = resolve(to ?? cashDraft());
    const linkId = uid();
    const desc = description.trim();
    const base = { description: desc, category: null, linkId, date };
    const firstId = store.addMovement({ ...base, cardId: from.id, kind: 'transfer', amount: -amountValue });
    store.addMovement({ ...base, cardId: dest!.id, kind: 'transfer', amount: amountValue });
    const isAdvance = from.kind === 'credit' && !isLoan(from);
    // La comisión es un gasto (Comisiones) en la cuenta de origen: en un avance, sube la deuda de la tarjeta.
    if (withFee && fee)
      store.addMovement({ cardId: from.id, kind: 'expense', amount: fee, description: isAdvance ? 'Comisión avance' : 'Comisión cajero', category: 'fees', linkId, date });
    const what = isAdvance ? 'Avance' : atm ? 'Retiro' : dest!.kind === 'credit' ? 'Pago' : 'Transferencia';
    return { firstId, text: `${what} de ${cop(amountValue)}: ${from.name} → ${dest!.name}${withFee && fee ? ` · comisión ${cop(fee)}` : ''}` };
  }

  function submit(ev: FormEvent) {
    ev.preventDefault();
    if (!validate() || !pickedCard || !amount) return;
    const store = useStore.getState();
    const card = resolve(pickedCard);
    rememberCard(card.id);
    const replacesGroup = !!editing && (isTransferEdit || type === 'transfer');

    // Lo anterior se quita (y se puede restaurar) cuando cambia la forma del movimiento.
    const before = replacesGroup ? store.removeMovement(editing!.id) : [];

    if (type === 'transfer') {
      const { firstId, text } = createTransfer(card, amount);
      toast({
        text: editing ? (advance ? 'Avance actualizado' : 'Transferencia actualizada') : text,
        action: {
          label: 'Deshacer',
          run: () => {
            useStore.getState().removeMovement(firstId);
            if (before.length) useStore.getState().restoreMovements(before);
          },
        },
      });
      onClose();
      return;
    }

    const signed = kind === 'adjust' ? (adjustUp ? amount : -amount) : amount;
    const input: MovementInput = { cardId: card.id, kind, amount: signed, description: description.trim(), category: validCategory, linkId: null, date };
    const label = kindLabel(card, kind);

    const count = withInstallments ? installments : 1;
    const inParts = count > 1 ? ` en ${count} cuotas` : '';

    /** Crea, actualiza o pausa la suscripción y registra los meses que ya pasaron. */
    const applyRepeat = (movementId: string): { recId: string | null; created: string[] } => {
      const st = useStore.getState();
      if (existingRec) {
        const patch = { ...existingRec, active: repeat };
        // Si cambias el mes más reciente, el cambio sigue en los próximos meses.
        if (repeat && date.slice(0, 7) >= existingRec.throughMonth)
          Object.assign(patch, { cardId: card.id, amount, description: description.trim(), category: validCategory, day: repeatDay });
        const changed = (['active', 'cardId', 'amount', 'description', 'category', 'day'] as const).some((k) => patch[k] !== existingRec[k]);
        if (changed) st.updateRecurring(existingRec.id, patch);
        return { recId: null, created: st.runRecurring() };
      }
      if (!repeat) return { recId: null, created: [] };
      const recId = st.startRecurring(movementId);
      return { recId, created: useStore.getState().runRecurring() };
    };
    const repeatText = (n: number) => (repeat && !existingRec ? ` · se repetirá el día ${repeatDay} de cada mes${n ? `; también registré ${n === 1 ? '1 mes atrasado' : `${n} meses atrasados`}` : ''}` : '');
    if (editing && !replacesGroup) {
      const prev = editing;
      store.updateMovement(editing.id, input);
      if (count > 1 || prevInstallments > 1) store.setInstallments(editing.id, count);
      const prevRec = existingRec;
      const rep = applyRepeat(editing.id);
      toast({
        text: `${label} actualizado${existingRec && existingRec.active && !repeat ? ' · ya no se repetirá' : repeatText(rep.created.length)}`,
        action: {
          label: 'Deshacer',
          run: () => {
            const st = useStore.getState();
            st.updateMovement(prev.id, prev);
            if (count > 1 || prevInstallments > 1) st.setInstallments(prev.id, prevInstallments);
            rep.created.forEach((id) => st.removeMovement(id));
            if (rep.recId) st.removeRecurring(rep.recId);
            else if (prevRec) st.updateRecurring(prevRec.id, prevRec);
          },
        },
      });
    } else {
      const id = store.addMovement(input);
      if (count > 1) store.setInstallments(id, count);
      const rep = applyRepeat(id);
      toast({
        text: editing ? `${label} actualizado` : `${label} de ${cop(amount)}${inParts} en ${card.name}${repeatText(rep.created.length)}`,
        action: {
          label: 'Deshacer',
          run: () => {
            rep.created.forEach((mid) => useStore.getState().removeMovement(mid));
            if (rep.recId) useStore.getState().removeRecurring(rep.recId);
            useStore.getState().setInstallments(id, 1);
            useStore.getState().removeMovement(id);
            if (before.length) useStore.getState().restoreMovements(before);
          },
        },
      });
    }
    onClose();
  }

  function onDelete() {
    if (!editing) return;
    const gone = useStore.getState().removeMovement(editing.id);
    toast({
      text: isTransferEdit ? 'Transferencia eliminada' : `${card ? kindLabel(card, editing.kind) : 'Movimiento'} eliminado`,
      tone: 'info',
      // Volver a crearlos con el mismo id evita duplicados al sincronizar.
      action: { label: 'Deshacer', run: () => useStore.getState().restoreMovements(gone) },
    });
    onClose();
  }

  const types: UIType[] = ['expense', 'in', 'transfer', ...(legacyKind ? (['legacy'] as UIType[]) : [])];
  const typeName = (t: UIType) => (t === 'legacy' ? (card ? kindLabel(card, legacyKind!) : typeLabel(legacyKind!)) : t === 'in' ? 'Ingreso' : t === 'expense' ? 'Gasto' : 'Transferencia');

  const footer = confirmDelete ? (
    <div className="confirm">
      <p>
        {isTransferEdit
          ? '¿Eliminar esta transferencia? Se quitan la salida, la entrada y la comisión, y los saldos se recalculan.'
          : `¿Eliminar este movimiento? El saldo de ${card?.name} se recalcula.`}
      </p>
      <div className="confirm__actions">
        <Button variant="secondary" onClick={() => setConfirmDelete(false)}>
          Cancelar
        </Button>
        <Button variant="danger" onClick={onDelete}>
          Eliminar
        </Button>
      </div>
    </div>
  ) : (
    <>
      {editing && (
        <Button variant="danger" className="foot-left" onClick={() => setConfirmDelete(true)}>
          <Icon name="trash" size={16} />
          <span className="hide-xs">Eliminar</span>
        </Button>
      )}
      <Button variant="secondary" onClick={onClose}>
        Cancelar
      </Button>
      <Button type="submit" form="movement-form" disabled={!card}>
        {editing ? 'Guardar' : 'Registrar'}
      </Button>
    </>
  );

  return (
    <ResponsiveSheet open onClose={onClose} title={editing ? 'Editar movimiento' : 'Registrar movimiento'} footer={footer}>
      {cards.length === 0 ? (
        <p className="muted">Primero agrega una tarjeta o cuenta.</p>
      ) : (
        <form id="movement-form" className="form" onSubmit={submit} noValidate>
          {/* Tipo */}
          <div className="seg-types" role="radiogroup" aria-label="Tipo de movimiento">
            {types.map((t) => (
              <button key={t} type="button" role="radio" aria-checked={t === type} className={`seg-type ${t === type ? 'is-on' : ''}`} onClick={() => pickType(t)}>
                <Icon name={t === 'expense' ? 'arrowUpRight' : t === 'in' ? 'arrowDownLeft' : t === 'transfer' ? 'transfer' : 'sliders'} size={16} />
                {typeName(t)}
              </button>
            ))}
          </div>

          {/* Tarjeta (o "Desde" en transferencias) */}
          <fieldset className="form__group">
            <legend className="field__label">{type === 'transfer' ? 'Desde' : 'Tarjeta o cuenta'}</legend>
            <CardPicker cards={cards} value={cardId} onChange={(id) => {
                setCardId(id);
                setErrors({});
              }} label={type === 'transfer' ? 'Desde' : 'Tarjeta o cuenta'} />
            {errors.card && <p className="field__error">{errors.card}</p>}
            {card && <p className="field__hint">{hintFor(type, card, kind)}</p>}
          </fieldset>

          {type === 'transfer' && (
            <>
              <label className="switch-row">
                <input type="checkbox" checked={atm} onChange={(e) => setAtm(e.target.checked)} />
                <span className="switch" aria-hidden="true" />
                <span className="switch-row__text">
                  <b>{advance ? 'Avance en cajero' : 'Retiro en cajero'}</b>
                  <span>{advance ? 'El dinero pasa a tu efectivo.' : 'El dinero pasa a tu efectivo y puedes anotar la comisión.'}</span>
                </span>
              </label>

              {!atm && (
                <fieldset className="form__group">
                  <legend className="field__label">{advance ? 'Cuenta donde llega' : 'Hacia'}</legend>
                  <CardPicker cards={destinations} value={to?.id ?? ''} onChange={(id) => {
                      setToId(id);
                      setErrors({});
                    }} label="Hacia" />
                  {errors.to ? (
                    <p className="field__error">{errors.to}</p>
                  ) : advance ? (
                    to && <p className="field__hint">Llega como saldo a {to.name}. No cuenta como ingreso.</p>
                  ) : (
                    to?.kind === 'credit' && <p className="field__hint">Pago a {to.name}: baja la deuda y cubre el extracto. No cuenta como gasto.</p>
                  )}
                </fieldset>
              )}
            </>
          )}

          <Field label="Valor" error={errors.amount} hint={!errors.amount && warning ? <span className="warn-text">{warning}</span> : undefined}>
            {(id) => (
              <MoneyInput
                id={id}
                size="lg"
                data-autofocus
                value={amount}
                onChange={(v) => {
                  setAmount(v);
                  setErrors((e) => ({ ...e, amount: '' }));
                }}
              />
            )}
          </Field>

          {withInstallments && (
            <Field
              label="Cuotas"
              hint={
                installments > 1 && amount
                  ? `${cop(Math.round(amount / installments))} al mes desde el pago del ${shortDate(firstInstallmentPay(card!, date))}. Si te cobran intereses, ajusta la cuota en ${isLoan(card!) ? 'Cuotas' : 'Diferidos'}.`
                  : isLoan(card!)
                    ? 'En cuántas cuotas la pagas.'
                    : 'A 1 cuota se paga completa en el próximo extracto.'
              }
            >
              {(id) => (
                <select id={id} className="input" value={installments} onChange={(e) => setInstallments(Number(e.target.value))}>
                  {INSTALLMENTS.map((n) => (
                    <option key={n} value={n}>
                      {n === 1 ? '1 cuota' : `${n} cuotas`}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}

          {withFee && (
            <Field
              label={advance ? 'Comisión del avance (opcional)' : 'Comisión del cajero (opcional)'}
              error={errors.fee}
              hint={advance ? 'Se suma a la deuda de la tarjeta y queda como gasto en Comisiones.' : 'Se registra como gasto en la categoría Comisiones.'}
            >
              {(id) => <MoneyInput id={id} value={fee} onChange={setFee} />}
            </Field>
          )}

          {categories.length > 0 && (
            <fieldset className="form__group">
              <legend className="field__label">Categoría{kind === 'refund' ? ' de la compra devuelta' : ''} (opcional)</legend>
              <div className="cats" role="radiogroup" aria-label="Categoría">
                {visible.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    role="radio"
                    aria-checked={c.id === validCategory}
                    className={`cat ${c.id === validCategory ? 'is-on' : ''}`}
                    onClick={() => pickCategory(c.id)}
                    title={c.hint}
                    aria-label={c.label}
                  >
                    <CategoryBadge category={c} size={34} />
                    <span className="cat__label">{c.label}</span>
                  </button>
                ))}
                <button
                  type="button"
                  className="cat cat--new"
                  onClick={() => {
                    // La nueva categoría queda elegida en este movimiento.
                    openCategory({
                      kind: kind === 'income' ? 'income' : 'expense',
                      onCreated: (id) => {
                        setCategory(id);
                        setCategoryTouched(true);
                      },
                    });
                  }}
                >
                  <span className="cat-icon" style={{ width: 34, height: 34 }} aria-hidden="true">
                    <Icon name="plus" size={16} />
                  </span>
                  <span className="cat__label">Nueva</span>
                </button>
                {ordered.length > SHOWN + 1 && (
                  <button type="button" className="cat cat--more" onClick={() => setAllCategories(!allCategories)} aria-expanded={allCategories}>
                    <span className="cat-icon cat-icon--more" style={{ width: 34, height: 34 }} aria-hidden="true">
                      <Icon name={allCategories ? 'chevronUp' : 'grid'} size={16} />
                    </span>
                    <span className="cat__label">{allCategories ? 'Menos' : 'Ver todas'}</span>
                  </button>
                )}
              </div>
            </fieldset>
          )}

          {validCategory === 'subscriptions' && (
            <fieldset className="form__group">
              <legend className="field__label">Servicio</legend>
              <div className={`services ${allServices ? 'services--all' : ''}`} aria-label="Servicios">
                {(allServices ? SERVICES : POPULAR_SERVICES).map((sv) => {
                  const on = detectService(description)?.id === sv.id;
                  return (
                    <button key={sv.id} type="button" className={`service ${on ? 'is-on' : ''}`} aria-pressed={on} onClick={() => setDescription(sv.name)}>
                      <ServiceLogo service={sv} size={28} />
                      <span>{sv.name}</span>
                    </button>
                  );
                })}
              </div>
              <button type="button" className="link-btn" onClick={() => setAllServices(!allServices)} aria-expanded={allServices}>
                {allServices ? 'Ver menos' : `Ver los ${SERVICES.length} servicios`}
              </button>
            </fieldset>
          )}

          {showRepeat && card && (
            <label className={`repeat ${repeat ? 'is-on' : ''}`}>
              <input type="checkbox" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} />
              <span className="repeat__text">
                <b>Repetir cada mes</b>
                <span>
                  {repeat
                    ? `Durgo lo registra solo el día ${repeatDay} de cada mes en ${card.name}.`
                    : existingRec
                      ? 'No se registrará en los próximos meses.'
                      : 'Actívalo si se cobra todos los meses.'}
                </span>
              </span>
              <Icon name="repeat" size={18} className="repeat__icon" />
            </label>
          )}

          <Field label="Descripción (opcional)">
            {(id) => (
              <input
                id={id}
                className="input"
                placeholder={type === 'expense' ? 'Mercado, gasolina, restaurante…' : type === 'in' ? (card?.kind === 'credit' ? 'Devolución de…' : 'Nómina, prima…') : atm ? 'Retiro' : 'Pago de la tarjeta, ahorro…'}
                maxLength={80}
                value={description}
                onChange={(e) => onDescription(e.target.value)}
              />
            )}
          </Field>

          <Field label="Fecha" error={errors.date}>
            {(id) => (
              <div className="date-row">
                <div className="chips chips--tight">
                  <button type="button" className={`chip ${date === today() ? 'is-selected' : ''}`} onClick={() => setDate(today())}>
                    Hoy
                  </button>
                  <button
                    type="button"
                    className={`chip ${date === toISO(addDays(new Date(), -1)) ? 'is-selected' : ''}`}
                    onClick={() => setDate(toISO(addDays(new Date(), -1)))}
                  >
                    Ayer
                  </button>
                </div>
                <input id={id} type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
              </div>
            )}
          </Field>
        </form>
      )}
    </ResponsiveSheet>
  );
}

function hintFor(type: UIType, card: Card, kind: MovementKind) {
  const credit = card.kind === 'credit';
  if (type === 'expense') return credit ? (isLoan(card) ? 'Sube la deuda del crédito.' : 'Sube la deuda de la tarjeta.') : 'Baja el saldo y cuenta como gasto del mes.';
  if (type === 'in') return credit ? 'Devolución o reembolso: baja la deuda y descuenta de tus gastos.' : 'Sube el saldo y cuenta como ingreso del mes.';
  if (type === 'transfer') return credit ? 'Avance: sube la deuda de la tarjeta y el dinero llega a tu cuenta como saldo, no como ingreso.' : 'Mueve dinero entre tus cuentas y tarjetas. No es gasto ni ingreso.';
  if (kind === 'adjust') return 'Corrección de saldo. Puedes cambiar el valor o la fecha.';
  return 'Movimiento registrado con la versión anterior. Puedes cambiar el valor o la fecha.';
}

/** Fila horizontal para elegir una tarjeta o cuenta. */
function CardPicker({ cards, value, onChange, label }: { cards: Card[]; value: string; onChange: (id: string) => void; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  // La elegida siempre a la vista.
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('.pick.is-on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [value]);
  return (
    <div className="pick-row" ref={ref} role="radiogroup" aria-label={label}>
      {cards.map((c) => (
        <button key={c.id} type="button" role="radio" aria-checked={c.id === value} className={`pick ${c.id === value ? 'is-on' : ''}`} onClick={() => onChange(c.id)}>
          <CardSwatch card={c} />
          <span className="pick__name">{c.name}</span>
          {c.last4 && c.kind !== 'cash' && <span className="pick__digits tnum">•{c.last4}</span>}
        </button>
      ))}
    </div>
  );
}

export function CardSwatch({ card, size = 'sm' }: { card: Card; size?: 'sm' | 'md' }) {
  // Los créditos no tienen tarjeta: se muestra el logo de la entidad.
  if (isLoan(card)) return <LenderLogo lender={lenderFor(card)} size={size === 'md' ? 32 : 20} />;
  return (
    <span className={`swatch-mini swatch-mini--${size}`} style={card.photo ? undefined : { background: skin(card.color).bg }} aria-hidden="true">
      {card.photo && <img src={card.photo} alt="" />}
    </span>
  );
}
