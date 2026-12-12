import { useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import type { Card } from '../data/types';
import { Button, IconButton } from '../components/ui';
import { Icon, type IconName } from '../components/Icon';
import { Logo } from '../components/Logo';
import { Toaster } from '../components/Toaster';
import { inDays, shortDate, today } from '../lib/dates';
import { dueReminders } from '../lib/finance';
import { askNotifications, isNative, notificationsAllowed, syncNativeReminders } from '../lib/nativeReminders';
import { useMediaQuery } from '../lib/useMediaQuery';
import { sortedCards, useStore } from '../store/useStore';
import { useSync } from '../sync/engine';
import { AccountButton, AccountSheet } from '../features/account/Account';
import { CardForm } from '../features/cards/CardForm';
import { CardsPage } from '../features/cards/CardsPage';
import { HomePage } from '../features/home/HomePage';
import { MovementsPage } from '../features/movements/MovementsPage';
import { MovementSheet } from '../features/movements/MovementSheet';
import { CalendarPage } from '../features/calendar/CalendarPage';
import { InsightsPage } from '../features/insights/InsightsPage';
import { CategoriesPage } from '../features/categories/CategoriesPage';
import { CategorySheet } from '../features/categories/CategorySheet';
import { CashSheet } from '../features/home/CashSheet';
import { ImportSheet } from '../features/import/ImportSheet';
import { setTheme, THEME_LABEL, useTheme, type Theme } from '../lib/theme';
import { go, href, useRoute, type Route } from './router';
import { useUI } from './ui';

const NAV: { route: Route; label: string; icon: IconName }[] = [
  { route: { name: 'home' }, label: 'Inicio', icon: 'home' },
  { route: { name: 'cards' }, label: 'Cuentas', icon: 'wallet' },
  { route: { name: 'movements' }, label: 'Movimientos', icon: 'list' },
  { route: { name: 'calendar' }, label: 'Calendario', icon: 'calendar' },
  { route: { name: 'insights' }, label: 'Análisis', icon: 'chart' },
];

export default function App() {
  const route = useRoute();
  const hydrated = useStore((s) => s.hydrated);
  const rawCards = useStore((s) => s.cards);
  const movements = useStore((s) => s.movements);
  const cards = useMemo(() => sortedCards(rawCards), [rawCards]);
  const wide = useMediaQuery('(min-width: 960px)');
  const { user, status, lastSync } = useSync();
  const ui = useUI();
  const [privateMode, setPrivate] = usePrivateMode();
  const theme = useTheme();

  // Cada sección empieza arriba (salvo cambiar de tarjeta dentro de Tarjetas en escritorio).
  const section = route.name;
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [section]);

  // Suscripciones: al abrir Durgo (y al volver a él) se registran los cobros del mes que ya llegaron.
  const recurring = useStore((s) => s.recurring);
  useEffect(() => {
    if (!hydrated) return;
    const run = () => {
      const ids = useStore.getState().runRecurring();
      if (ids.length) useUI.getState().toast({ text: ids.length === 1 ? 'Se registró 1 cobro de suscripción' : `Se registraron ${ids.length} cobros de suscripciones` });
    };
    run();
    const onVisible = () => document.visibilityState === 'visible' && run();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [hydrated, recurring]);

  const reminders = useMemo(() => dueReminders(cards, movements), [cards, movements]);
  useSystemNotifications(reminders, cards);

  // En un dispositivo nuevo, mientras baja la primera vez, no mostrar la bienvenida vacía.
  const firstDownload = !!user && !lastSync && status === 'syncing';
  const loading = !hydrated || (firstDownload && cards.length === 0);
  const empty = !loading && cards.length === 0;

  let page: ReactNode;
  if (loading) {
    page = (
      <div className="loading" aria-busy="true">
        <span className="spinner" aria-hidden="true" />
        {firstDownload && <p className="muted">Trayendo tus tarjetas…</p>}
      </div>
    );
  } else if (empty) {
    page = <Welcome onAdd={() => ui.openCard()} onSignIn={user ? undefined : () => ui.setAccount(true)} />;
  } else {
    switch (route.name) {
      case 'home':
        page = <HomePage />;
        break;
      case 'cards':
        page = <CardsPage selectedId={route.id} />;
        break;
      case 'movements':
        page = <MovementsPage cardId={route.cardId} />;
        break;
      case 'calendar':
        page = <CalendarPage />;
        break;
      case 'insights':
        page = <InsightsPage />;
        break;
      case 'categories':
        page = <CategoriesPage />;
        break;
    }
  }

  const tools = (
    <>
      <IconButton label={privateMode ? 'Mostrar cifras' : 'Ocultar cifras'} onClick={() => setPrivate(!privateMode)} aria-pressed={privateMode}>
        <Icon name={privateMode ? 'eyeOff' : 'eye'} />
      </IconButton>
      <IconButton
        label={`Tema: ${THEME_LABEL[theme]}. Cambiar`}
        title={`Tema: ${THEME_LABEL[theme]}`}
        onClick={() => {
          // Sistema → claro → oscuro → sistema.
          const next: Theme = theme === 'system' ? 'light' : theme === 'light' ? 'dark' : 'system';
          setTheme(next);
          ui.toast({ text: `Tema: ${THEME_LABEL[next].toLowerCase()}`, tone: 'info' });
        }}
      >
        <Icon name={theme === 'dark' ? 'moon' : theme === 'light' ? 'sun' : 'monitor'} />
      </IconButton>
      {cards.some((c) => c.kind === 'credit' && c.remindDays > 0) && <NotifyButton cards={cards} />}
      <AccountButton onClick={() => ui.setAccount(true)} />
    </>
  );

  return (
    <div className={`shell ${wide ? 'shell--wide' : 'shell--narrow'}`}>
      {wide ? (
        <aside className="side" aria-label="Navegación">
          <a href={href({ name: 'home' })} className="side__logo" aria-label="Durgo, inicio">
            <Logo />
          </a>
          {!empty && !loading && (
            <Button block onClick={() => ui.openMovement()} className="side__cta">
              <Icon name="plus" size={16} strokeWidth={2.2} />
              Registrar movimiento
            </Button>
          )}
          <nav className="side__nav">
            {NAV.map((n) => (
              <NavLink key={n.label} item={n} active={route.name === n.route.name} disabled={empty} />
            ))}
          </nav>
          <div className="side__foot">{tools}</div>
        </aside>
      ) : (
        <header className="appbar">
          <a href={href({ name: 'home' })} aria-label="Durgo, inicio">
            <Logo />
          </a>
          <div className="appbar__right">{tools}</div>
        </header>
      )}

      <main className="main" id="main">
        {page}
      </main>

      {!wide && !empty && !loading && (
        <>
          <button type="button" className="fab" onClick={() => ui.openMovement()} aria-label="Registrar movimiento">
            <Icon name="plus" size={24} strokeWidth={2.2} />
          </button>
          <nav className="tabbar" aria-label="Navegación">
            {NAV.map((n) => (
              <NavLink key={n.label} item={n} active={route.name === n.route.name} />
            ))}
          </nav>
        </>
      )}

      <MovementSheet />
      <CategorySheet />
      <CashSheet />
      <ImportSheet />
      <CardForm
        open={!!ui.cardSheet}
        card={ui.cardSheet?.card}
        loan={ui.cardSheet?.loan}
        onClose={ui.closeCard}
        onSaved={(id) => {
          if (!ui.cardSheet?.card) go({ name: 'cards', id });
        }}
      />
      <AccountSheet open={ui.accountOpen} onClose={() => ui.setAccount(false)} />
      <Toaster />
    </div>
  );
}

function NavLink({ item, active, disabled }: { item: (typeof NAV)[number]; active: boolean; disabled?: boolean }) {
  return (
    <a
      href={href(item.route)}
      className={`nav-link ${active ? 'is-active' : ''} ${disabled ? 'is-disabled' : ''}`}
      aria-current={active ? 'page' : undefined}
      aria-disabled={disabled || undefined}
      onClick={(e) => disabled && e.preventDefault()}
    >
      <Icon name={item.icon} size={20} strokeWidth={active ? 2 : 1.8} />
      <span>{item.label}</span>
    </a>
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
        Agrega tus tarjetas de crédito y débito, y billeteras digitales (tu efectivo se lleva aparte). Durgo te muestra tu deuda, el cupo disponible, las fechas de
        pago y lo que te falta para no pagar cuota de manejo.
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

/** Modo privado: difumina las cifras en pantalla. Se recuerda en este dispositivo. */
function usePrivateMode(): [boolean, (v: boolean) => void] {
  const [on, setOn] = useState(() => localStorage.getItem('durgo:private') === '1');
  useEffect(() => {
    document.documentElement.classList.toggle('is-private', on);
    localStorage.setItem('durgo:private', on ? '1' : '0');
  }, [on]);
  return [on, setOn];
}

/**
 * Recordatorios de pago.
 * App Android: notificaciones programadas en el sistema (llegan con la app cerrada).
 * Web: una notificación al día al abrir la app, si la persona dio permiso. Sin montos en el texto.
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
      .map((r) => `${cards.find((c) => c.id === r.cardId)?.name ?? 'Tarjeta'}: ${r.days < 0 ? 'fecha vencida' : inDays(r.days)} (${shortDate(r.date)})`)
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
