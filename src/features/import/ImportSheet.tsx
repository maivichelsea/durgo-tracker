import { useMemo, useRef, useState } from 'react';
import type { Card, MovementKind } from '../../data/types';
import { Button } from '../../components/ui';
import { Field } from '../../components/fields';
import { Icon } from '../../components/Icon';
import { ResponsiveSheet } from '../../components/Sheet';
import { Amount } from '../../components/Page';
import { shortDate, fromISO } from '../../lib/dates';
import { cop } from '../../lib/money';
import { isDuplicate, parseStatement, type StatementRow } from '../../lib/statements/parse';
import { PdfPasswordError, pdfLines } from '../../lib/statements/pdf';
import { detectService } from '../../data/services';
import { sortedCards, useStore, type MovementInput } from '../../store/useStore';
import { useUI } from '../../app/ui';
import { CardSwatch } from '../movements/MovementSheet';

const REFUND = /devoluc|reverso|reversion|anulac|reembolso/i;
/** Servicios donde casi siempre se compra algo (un domicilio, un viaje, un juego), no la suscripción. */
const NOT_ALWAYS_SUBSCRIPTION = new Set(['rappi', 'uber', 'steam', 'playstation', 'xbox', 'nintendo']);

interface Draft extends StatementRow {
  on: boolean;
  duplicate: boolean;
}

/** Importar un extracto en PDF: se lee en el dispositivo y se revisa antes de guardar. */
export function ImportSheet() {
  const state = useUI((s) => s.importSheet);
  const close = useUI((s) => s.closeImport);
  if (!state) return null;
  return <ImportBody initialCardId={state.cardId} onClose={close} />;
}

function ImportBody({ initialCardId, onClose }: { initialCardId?: string; onClose: () => void }) {
  const rawCards = useStore((s) => s.cards);
  const movements = useStore((s) => s.movements);
  const toast = useUI((s) => s.toast);
  const cards = useMemo(() => sortedCards(rawCards).filter((c) => c.kind !== 'cash'), [rawCards]);

  const [cardId, setCardId] = useState(initialCardId && cards.some((c) => c.id === initialCardId) ? initialCardId : (cards[0]?.id ?? ''));
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState('');
  const [needsPassword, setNeedsPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<Draft[] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const card = cards.find((c) => c.id === cardId) ?? null;
  const chosen = rows?.filter((r) => r.on) ?? [];
  const dupes = rows?.filter((r) => r.duplicate).length ?? 0;

  async function read() {
    if (!card || !file) return;
    setBusy(true);
    setError('');
    try {
      const lines = await pdfLines(file, password);
      const found = parseStatement(lines, { credit: card.kind === 'credit' });
      const mine = movements.filter((m) => m.cardId === card.id);
      setRows(found.map((r) => ({ ...r, duplicate: isDuplicate(r, mine), on: !isDuplicate(r, mine) })));
      setNeedsPassword(false);
    } catch (e) {
      if (e instanceof PdfPasswordError) {
        setNeedsPassword(true);
        setError(e.wrong ? 'La contraseña no es correcta.' : 'Este PDF tiene contraseña. Suele ser tu número de documento.');
      } else {
        setError('No pudimos leer este archivo. Revisa que sea el PDF del extracto.');
      }
    } finally {
      setBusy(false);
    }
  }

  function save() {
    if (!card || !chosen.length) return;
    const store = useStore.getState();
    const ids = chosen
      .slice()
      .sort((a, b) => a.index - b.index)
      .map((r) => {
        const id = store.addMovement(toMovement(card, r));
        // Compra a cuotas: el plan se arma desde la fecha de la compra (se puede ajustar en Diferidos o Cuotas).
        if (r.direction === 'out' && r.installments) store.setInstallments(id, r.installments.total);
        return id;
      });
    toast({
      text: `${ids.length} ${ids.length === 1 ? 'movimiento importado' : 'movimientos importados'} en ${card.name}`,
      action: { label: 'Deshacer', run: () => ids.forEach((id) => useStore.getState().removeMovement(id)) },
    });
    onClose();
  }

  const update = (index: number, patch: Partial<Draft>) => setRows((rs) => rs!.map((r) => (r.index === index ? { ...r, ...patch } : r)));
  const allOn = !!rows?.length && rows.every((r) => r.on);

  const footer = rows ? (
    <>
      <Button variant="secondary" onClick={() => setRows(null)}>
        Atrás
      </Button>
      <Button onClick={save} disabled={!chosen.length}>
        Importar {chosen.length || ''}
      </Button>
    </>
  ) : (
    <>
      <Button variant="secondary" onClick={onClose}>
        Cancelar
      </Button>
      <Button onClick={read} disabled={!card || !file || busy || (needsPassword && !password)}>
        {busy ? 'Leyendo…' : 'Leer extracto'}
      </Button>
    </>
  );

  return (
    <ResponsiveSheet
      open
      onClose={onClose}
      title="Importar extracto"
      subtitle={rows ? `${card?.name} · revisa antes de guardar` : 'El PDF se lee en este dispositivo: no se sube a ningún lado.'}
      footer={footer}
    >
      {!rows ? (
        <div className="form">
          {cards.length === 0 ? (
            <p className="muted">Primero agrega la cuenta o tarjeta del extracto.</p>
          ) : (
            <fieldset className="form__group">
              <legend className="field__label">¿De qué cuenta es el extracto?</legend>
              <div className="pick-row" role="radiogroup" aria-label="Cuenta del extracto">
                {cards.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    role="radio"
                    aria-checked={c.id === cardId}
                    className={`pick ${c.id === cardId ? 'is-on' : ''}`}
                    onClick={() => {
                      setCardId(c.id);
                      setError('');
                    }}
                  >
                    <CardSwatch card={c} />
                    <span className="pick__name">{c.name}</span>
                    {c.last4 && <span className="pick__digits tnum">•{c.last4}</span>}
                  </button>
                ))}
              </div>
            </fieldset>
          )}

          <input
            ref={fileRef}
            type="file"
            accept="application/pdf,.pdf"
            hidden
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setNeedsPassword(false);
              setPassword('');
              setError('');
            }}
          />
          <button type="button" className={`drop ${file ? 'has-file' : ''}`} onClick={() => fileRef.current?.click()}>
            <Icon name={file ? 'checkCircle' : 'receipt'} size={22} />
            <span className="drop__text">
              <b>{file ? file.name : 'Elegir el PDF del extracto'}</b>
              <span className="muted small">{file ? `${Math.max(1, Math.round(file.size / 1024))} KB · toca para cambiarlo` : 'Lo descargas de la app o el correo de tu banco.'}</span>
            </span>
          </button>

          {needsPassword && (
            <Field label="Contraseña del PDF" hint="Se usa solo para abrir el archivo aquí; no se guarda.">
              {(id) => (
                <input
                  id={id}
                  className="input"
                  type="password"
                  autoComplete="off"
                  inputMode="numeric"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && password && read()}
                />
              )}
            </Field>
          )}

          {error && (
            <p className="field__error" role="alert">
              {error}
            </p>
          )}

          <p className="muted small">
            Durgo busca los renglones con fecha y valor. Cada banco organiza su extracto distinto: revisa la lista antes de importar y corrige el
            sentido de los que no cuadren.
          </p>
        </div>
      ) : rows.length === 0 ? (
        <div className="import-empty">
          <Icon name="alert" size={22} />
          <p>
            <b>No encontramos movimientos en este PDF.</b>
          </p>
          <p className="muted small">Puede que Durgo aún no reconozca el formato de este banco. Prueba con otro extracto o regístralos a mano.</p>
        </div>
      ) : (
        <div className="import">
          <div className="import__bar">
            <label className="check">
              <input type="checkbox" checked={allOn} onChange={(e) => setRows(rows.map((r) => ({ ...r, on: e.target.checked })))} />
              <span>
                {rows.length} encontrados{dupes ? ` · ${dupes} ya registrado${dupes === 1 ? '' : 's'}` : ''}
              </span>
            </label>
            <span className="import__sum">
              <Amount value={chosen.reduce((s, r) => s + (r.direction === 'out' ? r.amount : 0), 0)} /> salen
            </span>
          </div>
          <ul className="import__list">
            {rows.map((r) => (
              <li key={r.index} className={`irow ${r.on ? '' : 'is-off'}`}>
                <label className="irow__check">
                  <input type="checkbox" checked={r.on} onChange={(e) => update(r.index, { on: e.target.checked })} aria-label={`Importar ${r.description}`} />
                </label>
                <span className="irow__text">
                  <span className="irow__title">{r.description}</span>
                  <span className="irow__sub">
                    {shortDate(fromISO(r.date))}
                    {r.installments && r.direction === 'out' && <span> · {r.installments.total} cuotas</span>}
                    {r.duplicate && <span className="irow__dup"> · ya está registrado</span>}
                  </span>
                </span>
                <button
                  type="button"
                  className={`irow__amount ${r.direction === 'in' ? 'pos' : ''}`}
                  onClick={() => update(r.index, { direction: r.direction === 'in' ? 'out' : 'in' })}
                  aria-label={`${cop(r.amount)}, ${r.direction === 'in' ? 'entra' : 'sale'}. Cambiar sentido`}
                  title="Toca para cambiar entre sale y entra"
                >
                  {r.direction === 'in' ? '+' : '−'}
                  {cop(r.amount)}
                </button>
              </li>
            ))}
          </ul>
          <p className="muted small">
            Toca un valor para cambiar entre <b>sale</b> (−) y <b>entra</b> (+).{' '}
            {card?.kind === 'credit' ? 'En la tarjeta, lo que entra se guarda como pago o devolución.' : 'Lo que entra se guarda como ingreso.'}
          </p>
        </div>
      )}
    </ResponsiveSheet>
  );
}

/** Movimiento a guardar según la cuenta y el sentido. */
function toMovement(card: Card, r: StatementRow): MovementInput {
  let kind: MovementKind;
  const amount = r.amount;
  if (r.direction === 'out') kind = 'expense';
  else if (card.kind !== 'credit') kind = 'income';
  else if (REFUND.test(r.description)) kind = 'refund';
  else {
    // Pago a la tarjeta (sin saber desde qué cuenta): una transferencia que entra.
    kind = 'transfer';
  }
  const service = kind === 'expense' ? detectService(r.description) : null;
  const subscription = !!service && !NOT_ALWAYS_SUBSCRIPTION.has(service.id);
  return { cardId: card.id, kind, amount, description: r.description, category: subscription ? 'subscriptions' : null, linkId: null, date: r.date };
}
