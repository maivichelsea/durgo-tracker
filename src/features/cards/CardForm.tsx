import { useRef, useState, type FormEvent } from 'react';
import type { Card, CardKind, HandlingFee, RateKind } from '../../data/types';
import { Button, Chip, Segmented } from '../../components/ui';
import { Field, MoneyInput } from '../../components/fields';
import { Icon } from '../../components/Icon';
import { ResponsiveSheet } from '../../components/Sheet';
import { convertRate, currentBalance } from '../../lib/finance';
import { photoToCard, rotate180 } from '../../lib/image';
import { cop } from '../../lib/money';
import { useMediaQuery } from '../../lib/useMediaQuery';
import { useStore, type CardInput } from '../../store/useStore';
import { useUI } from '../../app/ui';
import { CardArt } from './CardArt';
import { KIND_LABEL, SKINS } from './meta';
import { LENDERS, lenderByName } from '../../data/lenders';
import { LenderLogo } from '../../components/LenderLogo';

interface Props {
  open: boolean;
  onClose: () => void;
  /** Tarjeta a editar; sin ella, se crea una nueva. */
  card?: Card | null;
  /** Cuenta nueva que arranca como crédito o préstamo. */
  loan?: boolean;
  onSaved?: (id: string) => void;
}

// El efectivo no es una tarjeta: es un saldo aparte (ver Inicio).
// "Crédito o préstamo" se guarda como crédito (misma lógica de deuda) con credit.type = 'loan'.
type FormKind = CardKind | 'loan';
const KINDS: { value: FormKind; label: string }[] = [
  { value: 'credit', label: 'Tarjeta de crédito' },
  { value: 'loan', label: 'Crédito o préstamo' },
  { value: 'debit', label: KIND_LABEL.debit },
  { value: 'wallet', label: KIND_LABEL.wallet },
];
/** Atajos para los créditos más comunes: llenan nombre y entidad. */
const LOAN_PRESETS = LENDERS.map((l) => l.name);
const REMIND = [0, 1, 2, 3, 5, 7];
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

interface Draft {
  kind: CardKind;
  loan: boolean;
  name: string;
  issuer: string;
  last4: string;
  photo: string | null;
  color: number;
  balance: number | null;
  limit: number | null;
  cutDay: number;
  payDay: number;
  rate: string;
  rateKind: RateKind;
  fee: HandlingFee['mode'];
  feeAmount: number | null;
  feeThreshold: number | null;
  remindDays: number;
}

function draftFrom(card: Card | null | undefined, balance: number, loan = false): Draft {
  if (!card) {
    return {
      kind: 'credit',
      loan,
      name: '',
      issuer: '',
      last4: '',
      photo: null,
      color: Math.floor(Math.random() * 6),
      balance: null,
      limit: null,
      cutDay: 15,
      payDay: 30,
      rate: '',
      rateKind: 'EA',
      fee: 'none',
      feeAmount: null,
      feeThreshold: null,
      remindDays: 3,
    };
  }
  return {
    kind: card.kind,
    loan: card.credit?.type === 'loan',
    name: card.name,
    issuer: card.issuer,
    last4: card.last4,
    photo: card.photo,
    color: card.color,
    balance,
    limit: card.credit?.limit ?? null,
    cutDay: card.credit?.cutDay ?? 15,
    payDay: card.credit?.payDay ?? 30,
    rate: card.credit?.rate != null ? String(card.credit.rate).replace('.', ',') : '',
    rateKind: card.credit?.rateKind ?? 'EA',
    fee: card.fee.mode,
    feeAmount: card.fee.amount || null,
    feeThreshold: card.fee.threshold || null,
    remindDays: card.remindDays,
  };
}

const parseRate = (s: string) => {
  const n = Number(s.replace(',', '.'));
  return s.trim() && Number.isFinite(n) && n > 0 ? n : null;
};
const pct = (n: number) => `${n.toLocaleString('es-CO', { maximumFractionDigits: 2 })} %`;

export function CardForm({ open, onClose, card, loan, onSaved }: Props) {
  if (!open) return null;
  // Se monta de nuevo cada vez que abre, así el borrador arranca limpio.
  return <CardFormBody onClose={onClose} card={card} loan={loan} onSaved={onSaved} />;
}

function CardFormBody({ onClose, card, loan, onSaved }: Omit<Props, 'open'>) {
  const movements = useStore((s) => s.movements);
  const addCard = useStore((s) => s.addCard);
  const updateCard = useStore((s) => s.updateCard);
  const removeCard = useStore((s) => s.removeCard);
  const toast = useUI((s) => s.toast);
  const [d, setD] = useState<Draft>(() => draftFrom(card, card ? currentBalance(card, movements) : 0, loan));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const camRef = useRef<HTMLInputElement>(null);
  const touch = useMediaQuery('(pointer: coarse)');
  const originalBalance = card ? currentBalance(card, movements) : 0;
  const balanceChanged = !!card && card.kind === d.kind && (d.balance ?? 0) !== originalBalance;
  const balanceHint = balanceChanged ? 'Se registrará un ajuste por la diferencia; tus movimientos no cambian.' : undefined;

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => {
    setD((p) => ({ ...p, [k]: v }));
    setErrors((e) => (e[k] ? { ...e, [k]: '' } : e));
  };

  const isCredit = d.kind === 'credit';
  const isLoanDraft = isCredit && d.loan;
  const hasDigits = d.kind !== 'cash' && !isLoanDraft;
  // Cuota de manejo: solo tarjetas de crédito (débito, billeteras, efectivo y créditos no la tienen).
  const hasFee = d.kind === 'credit' && !isLoanDraft;
  const rate = parseRate(d.rate);
  const conv = rate ? convertRate(rate, d.rateKind) : null;
  const available = isCredit && d.limit != null ? d.limit - (d.balance ?? 0) : null;

  async function onPhoto(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      set('photo', await photoToCard(file));
    } catch {
      setErrors((e) => ({ ...e, photo: 'No pudimos leer esa imagen. Prueba con otra foto.' }));
    } finally {
      setBusy(false);
      for (const r of [fileRef, camRef]) if (r.current) r.current.value = '';
    }
  }

  function validate() {
    const e: Record<string, string> = {};
    if (!d.name.trim()) e.name = 'Ponle un nombre para reconocerla.';
    if (hasDigits && d.last4 && !/^\d{4}$/.test(d.last4)) e.last4 = 'Deben ser exactamente 4 dígitos.';
    if (isCredit && !isLoanDraft && !d.limit) e.limit = 'Escribe el cupo total de la tarjeta.';
    if (d.rate.trim() && !rate) e.rate = 'Escribe solo el número, por ejemplo 28,5.';
    if (rate && d.rateKind === 'MV' && rate > 10) e.rate = 'Una tasa mensual tan alta no es común. ¿Seguro que es M.V. y no E.A.?';
    if (hasFee && d.fee !== 'none' && !d.feeAmount) e.feeAmount = 'Escribe el valor de la cuota.';
    if (hasFee && d.fee === 'waiver' && !d.feeThreshold) e.feeThreshold = 'Escribe el monto mínimo de compras.';
    setErrors(e);
    return !Object.values(e).some(Boolean);
  }

  function submit(ev: FormEvent) {
    ev.preventDefault();
    if (!validate()) return;
    const input: CardInput = {
      kind: d.kind,
      name: d.name.trim(),
      issuer: d.issuer.trim(),
      last4: hasDigits ? d.last4 : '',
      photo: d.kind === 'cash' ? null : d.photo,
      color: d.color,
      balance: d.balance ?? 0,
      // Los diferidos se editan aparte: se conservan al editar la tarjeta.
      credit: isCredit
        ? {
            limit: d.limit ?? 0,
            // Sin corte: el ciclo de un crédito va de un pago al siguiente.
            cutDay: isLoanDraft ? d.payDay : d.cutDay,
            payDay: d.payDay,
            rate,
            rateKind: d.rateKind,
            ...(isLoanDraft ? { type: 'loan' as const } : {}),
            deferred: card?.credit?.deferred,
          }
        : null,
      fee:
        hasFee && d.fee !== 'none'
          ? { mode: d.fee, amount: d.feeAmount ?? 0, threshold: d.fee === 'waiver' ? (d.feeThreshold ?? 0) : 0 }
          : { mode: 'none', amount: 0, threshold: 0 },
      remindDays: isCredit ? d.remindDays : 0,
    };
    if (card) {
      updateCard(card.id, input);
      onSaved?.(card.id);
      toast({ text: `${input.name} actualizada` });
    } else {
      onSaved?.(addCard(input));
      toast({ text: `${input.name} agregada` });
    }
    onClose();
  }

  const footer = confirmDelete ? (
    <div className="confirm">
      <p>
        ¿Eliminar <b>{card?.name}</b> y sus movimientos? No se puede deshacer.
      </p>
      <div className="confirm__actions">
        <Button variant="secondary" onClick={() => setConfirmDelete(false)}>
          Cancelar
        </Button>
        <Button
          variant="danger"
          onClick={() => {
            removeCard(card!.id);
            toast({ text: `${card!.name} eliminada`, tone: 'info' });
            onClose();
          }}
        >
          Eliminar
        </Button>
      </div>
    </div>
  ) : (
    <>
      {card && (
        <Button variant="danger" className="foot-left" onClick={() => setConfirmDelete(true)}>
          <Icon name="trash" size={16} />
          Eliminar
        </Button>
      )}
      <Button variant="secondary" onClick={onClose}>
        Cancelar
      </Button>
      <Button type="submit" form="card-form" disabled={busy}>
        {card ? 'Guardar cambios' : isLoanDraft ? 'Agregar crédito' : 'Agregar tarjeta'}
      </Button>
    </>
  );

  return (
    <ResponsiveSheet
      open
      onClose={onClose}
      title={card ? `Editar ${isLoanDraft ? 'crédito' : 'cuenta'}` : isLoanDraft ? 'Nuevo crédito' : 'Nueva cuenta'}
      footer={footer}
    >
      <form id="card-form" className="form" onSubmit={submit} noValidate>
        <fieldset className="form__group">
          <legend className="sr-only">Tipo</legend>
          <div className="chips">
            {KINDS.map((k) => {
              const on = k.value === 'loan' ? isLoanDraft : d.kind === k.value && !(k.value === 'credit' && d.loan);
              return (
                <Chip
                  key={k.value}
                  selected={on}
                  onClick={() => {
                    set('kind', k.value === 'loan' ? 'credit' : k.value);
                    set('loan', k.value === 'loan');
                  }}
                >
                  {k.label}
                </Chip>
              );
            })}
          </div>
        </fieldset>

        {isLoanDraft && !card && (
          <div className="form__group">
            <p className="field__label">¿Cuál es?</p>
            <div className="chips">
              {LOAN_PRESETS.map((n) => (
                <Chip
                  key={n}
                  className="chip--logo"
                  selected={d.name === n}
                  onClick={() => {
                    set('name', n);
                    if (!n.startsWith('Crédito') && !n.startsWith('Adelanto')) set('issuer', n);
                  }}
                >
                  <LenderLogo lender={lenderByName(n)} size={22} />
                  {n}
                </Chip>
              ))}
            </div>
          </div>
        )}

        {/* Vista previa y foto (los créditos no tienen tarjeta física) */}
        {!isLoanDraft && (
          <div className="preview">
            <CardArt card={{ ...d, name: d.name || (d.kind === 'cash' ? 'Efectivo' : 'Mi tarjeta') }} className="preview__art" />
            {d.kind !== 'cash' && (
              <div className="preview__actions">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  tabIndex={-1}
                  aria-hidden="true"
                  onChange={(e) => onPhoto(e.target.files?.[0])}
                />
                <input
                  ref={camRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="sr-only"
                  tabIndex={-1}
                  aria-hidden="true"
                  onChange={(e) => onPhoto(e.target.files?.[0])}
                />
                {busy ? (
                  <Button variant="secondary" size="sm" disabled>
                    Procesando…
                  </Button>
                ) : touch ? (
                  <>
                    <Button variant="secondary" size="sm" onClick={() => camRef.current?.click()}>
                      <Icon name="camera" size={16} />
                      Cámara
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
                      Galería
                    </Button>
                  </>
                ) : (
                  <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
                    <Icon name="camera" size={16} />
                    {d.photo ? 'Cambiar foto' : 'Subir foto'}
                  </Button>
                )}
                {d.photo && (
                  <>
                    <Button variant="ghost" size="sm" onClick={async () => d.photo && set('photo', await rotate180(d.photo))}>
                      Girar
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => set('photo', null)}>
                      Quitar
                    </Button>
                  </>
                )}
              </div>
            )}
            {errors.photo && <p className="field__error">{errors.photo}</p>}
            {!d.photo && (
              <div className="swatches" role="radiogroup" aria-label="Color de la tarjeta">
                {SKINS.map((s, i) => (
                  <button
                    key={s.name}
                    type="button"
                    role="radio"
                    aria-checked={d.color === i}
                    aria-label={s.name}
                    title={s.name}
                    className={`swatch ${d.color === i ? 'is-on' : ''}`}
                    style={{ background: s.bg }}
                    onClick={() => set('color', i)}
                  />
                ))}
              </div>
            )}
            {d.kind !== 'cash' && !d.photo && (
              <p className="field__hint">
                Con la foto la verás como en tu billetera. Tapa el número completo y el código de seguridad antes de tomarla.
              </p>
            )}
          </div>
        )}

        <div className="form__row">
          <Field label="Nombre" error={errors.name} className="grow">
            {(id) => (
              <input
                id={id}
                className="input"
                placeholder={
                  isLoanDraft
                    ? 'Addi'
                    : isCredit
                      ? 'Visa Platinum'
                      : d.kind === 'wallet'
                        ? 'Nequi'
                        : d.kind === 'cash'
                          ? 'Billetera'
                          : 'Cuenta de ahorros'
                }
                value={d.name}
                onChange={(e) => set('name', e.target.value)}
              />
            )}
          </Field>
          {d.kind !== 'cash' && (
            <Field label="Entidad" className="grow">
              {(id) => (
                <input
                  id={id}
                  className="input"
                  placeholder={isLoanDraft ? 'Addi, Brilla, tu banco…' : d.kind === 'wallet' ? 'Bancolombia' : 'Banco'}
                  value={d.issuer}
                  onChange={(e) => set('issuer', e.target.value)}
                />
              )}
            </Field>
          )}
          {hasDigits && (
            <Field label="Últimos 4" error={errors.last4} className="w-digits">
              {(id) => (
                <input
                  id={id}
                  className="input tnum"
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="1234"
                  value={d.last4}
                  onChange={(e) => set('last4', e.target.value.replace(/\D/g, '').slice(0, 4))}
                />
              )}
            </Field>
          )}
        </div>

        {isCredit ? (
          <>
            <div className="form__row">
              <Field label={isLoanDraft ? 'Cupo aprobado (opcional)' : 'Cupo total'} error={errors.limit} className="grow">
                {(id) => <MoneyInput id={id} value={d.limit} onChange={(v) => set('limit', v)} />}
              </Field>
              <Field label="Deuda actual" className="grow" hint={balanceHint}>
                {(id) => <MoneyInput id={id} value={d.balance} onChange={(v) => set('balance', v)} />}
              </Field>
            </div>
            {available !== null && !(isLoanDraft && !d.limit) && (
              <p className={`calc ${available < 0 ? 'calc--danger' : ''}`}>
                Disponible: <b className="tnum">{cop(available)}</b>
              </p>
            )}

            <div className="form__row">
              {!isLoanDraft && (
                <Field label="Día de corte" className="grow">
                  {(id) => (
                    <select id={id} className="input" value={d.cutDay} onChange={(e) => set('cutDay', Number(e.target.value))}>
                      {DAYS.map((n) => (
                        <option key={n} value={n}>
                          {n} de cada mes
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
              )}
              <Field label={isLoanDraft ? 'Día de pago de la cuota' : 'Día límite de pago'} className="grow">
                {(id) => (
                  <select id={id} className="input" value={d.payDay} onChange={(e) => set('payDay', Number(e.target.value))}>
                    {DAYS.map((n) => (
                      <option key={n} value={n}>
                        {n} de cada mes
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            </div>

            <Field
              label="Tasa de interés"
              error={errors.rate}
              hint={
                conv
                  ? d.rateKind === 'EA'
                    ? `Equivale a ${pct(conv.mv)} mes vencido`
                    : `Equivale a ${pct(conv.ea)} efectiva anual`
                  : 'Escríbela como aparece en tu extracto: E.A. o M.V.'
              }
            >
              {(id) => (
                <div className="rate">
                  <div className="money">
                    <input
                      id={id}
                      className="input tnum"
                      inputMode="decimal"
                      placeholder="28,5"
                      value={d.rate}
                      onChange={(e) => set('rate', e.target.value.replace(/[^\d.,]/g, ''))}
                    />
                    <span className="money__suffix" aria-hidden="true">
                      %
                    </span>
                  </div>
                  <Segmented
                    label="Tipo de tasa"
                    options={[
                      { value: 'EA', label: 'E.A.' },
                      { value: 'MV', label: 'M.V.' },
                    ]}
                    value={d.rateKind}
                    onChange={(v) => set('rateKind', v)}
                  />
                </div>
              )}
            </Field>
          </>
        ) : (
          <Field label={d.kind === 'cash' ? 'Efectivo que tienes' : 'Saldo actual'} hint={balanceHint}>
            {(id) => <MoneyInput id={id} value={d.balance} onChange={(v) => set('balance', v)} />}
          </Field>
        )}

        {hasFee && (
          <div className="form__group">
            <p className="field__label">Cuota de manejo mensual</p>
            <Segmented
              label="Cuota de manejo"
              className="seg--block"
              options={[
                { value: 'none', label: 'No cobra' },
                { value: 'fixed', label: 'Fija' },
                { value: 'waiver', label: 'Con condición' },
              ]}
              value={d.fee}
              onChange={(v) => set('fee', v)}
            />
            {d.fee !== 'none' && (
              <div className="form__row">
                <Field label="Valor de la cuota" error={errors.feeAmount} className="grow">
                  {(id) => <MoneyInput id={id} value={d.feeAmount} onChange={(v) => set('feeAmount', v)} />}
                </Field>
                {d.fee === 'waiver' && (
                  <Field label="No se cobra si compras al menos" error={errors.feeThreshold} className="grow">
                    {(id) => <MoneyInput id={id} value={d.feeThreshold} onChange={(v) => set('feeThreshold', v)} />}
                  </Field>
                )}
              </div>
            )}
            {d.fee === 'waiver' && (
              <p className="field__hint">
                Durgo suma tus compras {isCredit ? 'entre un corte y el siguiente' : 'del mes'} y te dice cuánto te falta para no pagarla.
              </p>
            )}
          </div>
        )}

        {isCredit && (
          <Field label="Recordarme el pago" hint="Te avisamos al abrir Durgo y puedes añadirlo a tu calendario.">
            {(id) => (
              <select id={id} className="input" value={d.remindDays} onChange={(e) => set('remindDays', Number(e.target.value))}>
                {REMIND.map((n) => (
                  <option key={n} value={n}>
                    {n === 0 ? 'Sin recordatorio' : n === 1 ? '1 día antes' : `${n} días antes`}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
      </form>
    </ResponsiveSheet>
  );
}
