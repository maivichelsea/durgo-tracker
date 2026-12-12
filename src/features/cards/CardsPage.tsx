import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Card } from '../../data/types';
import { Button, IconButton } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { Logo } from '../../components/Logo';
import { inDays, shortDate, today } from '../../lib/dates';
import { currentBalance, dueReminders } from '../../lib/finance';
import { cop } from '../../lib/money';
import { useMediaQuery } from '../../lib/useMediaQuery';
import { sortedCards, useStore } from '../../store/useStore';
import { CardDetail } from './CardDetail';
import { CardForm } from './CardForm';
import { CardStack } from './CardStack';
import { AccountButton, AccountSheet } from '../account/Account';
import { useSync } from '../../sync/engine';
import { askNotifications, isNative, notificationsAllowed, syncNativeReminders } from '../../lib/nativeReminders';

export default function CardsPage() {
  const hydrated = useStore((s) => s.hydrated);
  const rawCards = useStore((s) => s.cards);
  const movements = useStore((s) => s.movements);
  const cards = useMemo(() => sortedCards(rawCards), [rawCards]);
  const wide = useMediaQuery('(min-width: 960px)');

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [form, setForm] = useState<{ card: Card | null } | null>(null);
  // Si se borra la tarjeta abierta, `selected` queda en null y la pila vuelve a abrirse sola.
  const selected = cards.find((c) => c.id === selectedId) ?? null;

  // Al abrir una tarjeta en el teléfono, volver arriba para verla completa.
  const select = useCallback(
    (id: string | null) => {
      setSelectedId(id);
      if (!wide) window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [wide],
  );

  const totals = useMemo(() => {
    let money = 0;
    let debt = 0;
    let available = 0;
    for (const c of cards) {
      const b = currentBalance(c, movements);
      if (c.kind === 'credit') {
        debt += b;
        available += (c.credit?.limit ?? 0) - b;
      } else money += b;
    }
    return { money, debt, available, hasCredit: cards.some((c) => c.kind === 'credit') };
  }, [cards, movements]);

  const reminders = useMemo(() => dueReminders(cards, movements), [cards, movements]);
  useSystemNotifications(reminders, cards);

  const openNew = useCallback(() => setForm({ card: null }), []);
  const closeForm = useCallback(() => setForm(null), []);
  const [account, setAccount] = useState(false);
  const closeAccount = useCallback(() => setAccount(false), []);
  const { user, status, lastSync } = useSync();
  // En un dispositivo nuevo, mientras baja la primera vez, no mostrar la bienvenida vacía.
  const firstDownload = !!user && !lastSync && status === 'syncing';

  return (
    <div className="app">
      <header className="appbar">
        <Logo />
        <div className="appbar__right">
          <AccountButton onClick={() => setAccount(true)} />
          {cards.some((c) => c.kind === 'credit' && c.remindDays > 0) && <NotifyButton cards={cards} />}
          {cards.length > 0 && (
            <Button size="sm" onClick={openNew}>
              <Icon name="plus" size={16} strokeWidth={2.2} />
              Tarjeta
            </Button>
          )}
        </div>
      </header>

      <main className={`page ${selected ? 'has-selection' : ''}`}>
        {!hydrated || (firstDownload && cards.length === 0) ? (
          <div className="loading" aria-busy="true">
            {firstDownload && <p className="muted">Trayendo tus tarjetas…</p>}
          </div>
        ) : cards.length === 0 ? (
          <Welcome onAdd={openNew} onSignIn={user ? undefined : () => setAccount(true)} />
        ) : (
          <div className="layout">
            <div className="layout__left">
              <div className={`intro ${selected && !wide ? 'is-hidden' : ''}`}>
                <h1>Tarjetas</h1>
                <div className="totals">
                  <div className="total">
                    <span className="total__label">En cuentas</span>
                    <span className="total__value tnum">{cop(totals.money)}</span>
                  </div>
                  {totals.hasCredit && (
                    <>
                      <div className="total">
                        <span className="total__label">Deuda</span>
                        <span className="total__value tnum">{cop(totals.debt)}</span>
                      </div>
                      <div className="total">
                        <span className="total__label">Cupo libre</span>
                        <span className="total__value tnum">{cop(totals.available)}</span>
                      </div>
                    </>
                  )}
                </div>
                {reminders.length > 0 && (
                  <ul className="alerts">
                    {reminders.map((r) => {
                      const c = cards.find((x) => x.id === r.cardId)!;
                      return (
                        <li key={r.cardId}>
                          <button type="button" className="alert" onClick={() => select(c.id)}>
                            <Icon name="bell" size={16} />
                            <span>
                              Pagar <b>{c.name}</b> {inDays(r.days)} · {shortDate(r.date)}
                            </span>
                            <span className="alert__amount tnum">{cop(currentBalance(c, movements))}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <CardStack cards={cards} selectedId={selectedId} onSelect={select} />

              {!selected && <p className="stack-hint muted">Toca una tarjeta para ver su detalle y movimientos.</p>}
            </div>

            <div className="layout__right">
              {selected ? (
                <CardDetail
                  key={selected.id}
                  card={selected}
                  onEdit={() => setForm({ card: selected })}
                  onBack={wide ? undefined : () => select(null)}
                />
              ) : (
                wide && (
                  <div className="placeholder">
                    <Icon name="card" size={30} strokeWidth={1.5} />
                    <p>Elige una tarjeta para ver su detalle y todos sus movimientos.</p>
                  </div>
                )
              )}
            </div>
          </div>
        )}
      </main>

      <CardForm open={!!form} card={form?.card} onClose={closeForm} onSaved={(id) => setSelectedId(id)} />
      <AccountSheet open={account} onClose={closeAccount} />
    </div>
  );
}

function Welcome({ onAdd, onSignIn }: { onAdd: () => void; onSignIn?: () => void }) {
  return (
    <div className="welcome">
      <div className="welcome__art" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <h1>Todas tus tarjetas, en un solo lugar.</h1>
      <p className="muted">
        Agrega tus tarjetas de crédito y débito, billeteras digitales y efectivo. Durgo te muestra el disponible, las fechas de corte y pago, y lo que
        te falta para no pagar cuota de manejo.
      </p>
      <Button onClick={onAdd}>
        <Icon name="plus" size={16} strokeWidth={2.2} />
        Agregar mi primera tarjeta
      </Button>
      {onSignIn && (
        <button type="button" className="link-btn" onClick={onSignIn}>
          ¿Ya usas Durgo en otro dispositivo? Inicia sesión
        </button>
      )}
    </div>
  );
}

/**
 * Recordatorios de pago.
 * App Android: notificaciones programadas en el sistema (llegan con la app cerrada).
 * Web: una notificación al día al abrir la app, si la persona dio permiso.
 */
function useSystemNotifications(reminders: ReturnType<typeof dueReminders>, cards: Card[]) {
  const lastNotified = useStore((s) => s.lastNotified);
  const setLastNotified = useStore((s) => s.setLastNotified);
  const hydrated = useStore((s) => s.hydrated);

  useEffect(() => {
    if (!hydrated || !isNative) return;
    syncNativeReminders(cards).catch(() => {});
  }, [hydrated, cards]);

  useEffect(() => {
    if (isNative || !hydrated || !reminders.length || !('Notification' in window) || Notification.permission !== 'granted') return;
    const day = today();
    if (lastNotified === day) return;
    const body = reminders
      .map((r) => `${cards.find((c) => c.id === r.cardId)?.name ?? 'Tarjeta'}: ${inDays(r.days)} (${shortDate(r.date)})`)
      .join('\n');
    navigator.serviceWorker?.ready
      .then((reg) => reg.showNotification('Pagos de tarjetas cerca', { body, icon: 'icon-192.png', tag: 'durgo-pagos' }))
      .catch(() => new Notification('Pagos de tarjetas cerca', { body }));
    setLastNotified(day);
  }, [hydrated, reminders, cards, lastNotified, setLastNotified]);
}

/** Campana para activar las notificaciones; desaparece cuando ya están activas. */
function NotifyButton({ cards }: { cards: Card[] }) {
  const [allowed, setAllowed] = useState<boolean | null>(() =>
    isNative ? null : 'Notification' in window ? Notification.permission !== 'default' : true,
  );

  useEffect(() => {
    if (!isNative) return;
    let alive = true;
    notificationsAllowed().then((ok) => alive && setAllowed(ok));
    return () => {
      alive = false;
    };
  }, []);

  if (allowed !== false) return null;
  const ask = async () => {
    if (isNative) {
      const ok = await askNotifications();
      setAllowed(ok);
      if (ok) await syncNativeReminders(cards);
    } else {
      await Notification.requestPermission();
      setAllowed(true);
    }
  };
  return (
    <IconButton label="Activar recordatorios de pago" onClick={ask}>
      <Icon name="bell" />
    </IconButton>
  );
}
