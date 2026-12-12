import { useEffect, useState, type FormEvent } from 'react';
import { Button, IconButton } from '../../components/ui';
import { Field } from '../../components/fields';
import { Icon, type IconName } from '../../components/Icon';
import { ResponsiveSheet } from '../../components/Sheet';
import { useStore } from '../../store/useStore';
import { sendLink, signOut, syncNow, useSync, type SyncStatus } from '../../sync/engine';

const STATUS: Record<SyncStatus, { icon: IconName; label: string }> = {
  off: { icon: 'cloudOff', label: 'Solo en este dispositivo' },
  syncing: { icon: 'refresh', label: 'Sincronizando…' },
  synced: { icon: 'cloudCheck', label: 'Sincronizado' },
  offline: { icon: 'cloudOff', label: 'Sin conexión: se sincroniza al volver' },
  error: { icon: 'cloudAlert', label: 'No se pudo sincronizar' },
};

/** Botón de la barra: muestra el estado de la nube y abre la cuenta. */
export function AccountButton({ onClick }: { onClick: () => void }) {
  const { user, status } = useSync();
  const pending = useStore((s) => Object.keys(s.sync.dirty).length + Object.keys(s.sync.tombstones).length);
  const s = user ? STATUS[status] : { icon: 'cloud' as IconName, label: 'Iniciar sesión para sincronizar' };
  return (
    <IconButton label={s.label} onClick={onClick} className={`account-btn is-${user ? status : 'anon'}`}>
      <Icon name={s.icon} />
      {user && pending > 0 && status !== 'syncing' && <span className="account-btn__dot" aria-hidden="true" />}
    </IconButton>
  );
}

export function AccountSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return <AccountBody onClose={onClose} />;
}

function AccountBody({ onClose }: { onClose: () => void }) {
  const user = useSync((s) => s.user);
  return (
    <ResponsiveSheet open onClose={onClose} title={user ? 'Tu cuenta' : 'Sincroniza tus tarjetas'}>
      {user ? <SignedIn onClose={onClose} /> : <SignIn />}
    </ResponsiveSheet>
  );
}

function SignIn() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (!cooldown) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  async function send(e?: FormEvent) {
    e?.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setError('Escribe un correo válido.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await sendLink(email.trim());
      setSent(true);
      setCooldown(60);
    } catch (err) {
      setError(authMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return !sent ? (
    <form className="form account" onSubmit={send} noValidate>
      <p className="muted">
        Inicia sesión con tu correo para ver las mismas tarjetas y movimientos en el teléfono y en el computador. Te enviamos un enlace, sin
        contraseñas.
      </p>
      <Field label="Correo" error={error}>
        {(id) => (
          <input
            id={id}
            className="input"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="tu@correo.com"
            data-autofocus
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        )}
      </Field>
      <Button type="submit" block disabled={busy}>
        <Icon name="mail" size={16} />
        {busy ? 'Enviando…' : 'Enviarme el enlace'}
      </Button>
      <p className="field__hint">Lo que ya tienes en este dispositivo se sube a tu cuenta al entrar.</p>
    </form>
  ) : (
    <div className="account">
      <div className="account__sent">
        <Icon name="mail" size={28} strokeWidth={1.5} />
        <p>
          Revisa <b>{email}</b>
        </p>
        <p className="muted">
          Abre el correo de Supabase en este mismo dispositivo y toca <b>Sign in</b>. Durgo se abre con tu sesión iniciada y empieza a
          sincronizar. Si no llega, revisa la carpeta de spam.
        </p>
      </div>
      {error && <p className="field__error">{error}</p>}
      <div className="account__links">
        <button type="button" className="link-btn" onClick={() => (setSent(false), setError(null))}>
          Cambiar correo
        </button>
        <button type="button" className="link-btn" disabled={cooldown > 0 || busy} onClick={() => send()}>
          {cooldown > 0 ? `Reenviar en ${cooldown} s` : 'Reenviar enlace'}
        </button>
      </div>
    </div>
  );
}

function SignedIn({ onClose }: { onClose: () => void }) {
  const { user, status, lastSync, error } = useSync();
  const pending = useStore((s) => Object.keys(s.sync.dirty).length + Object.keys(s.sync.tombstones).length);
  const [leaving, setLeaving] = useState<'idle' | 'busy' | number>('idle');
  const st = STATUS[status];

  async function leave(force = false) {
    setLeaving('busy');
    const left = await signOut(force);
    if (left) setLeaving(left);
    else onClose();
  }

  return (
    <div className="account">
      <div className="account__user">
        <span className="account__avatar" aria-hidden="true">
          {user!.email.slice(0, 1).toUpperCase()}
        </span>
        <div>
          <p className="account__email">{user!.email}</p>
          <p className={`account__status is-${status}`}>
            <Icon name={st.icon} size={15} className={status === 'syncing' ? 'spin' : ''} />
            {st.label}
            {status === 'synced' && lastSync && <span className="muted"> · {timeAgo(lastSync)}</span>}
          </p>
        </div>
      </div>

      {status === 'error' && error && <p className="notice">{error}</p>}
      {pending > 0 && status !== 'syncing' && (
        <p className="notice notice--info">
          {pending === 1 ? 'Hay 1 cambio' : `Hay ${pending} cambios`} de este dispositivo sin subir todavía.
        </p>
      )}

      <Button variant="secondary" block onClick={() => syncNow()} disabled={status === 'syncing'}>
        <Icon name="refresh" size={16} className={status === 'syncing' ? 'spin' : ''} />
        Sincronizar ahora
      </Button>

      {typeof leaving === 'number' ? (
        <div className="confirm">
          <p>
            {leaving === 1 ? 'Queda 1 cambio' : `Quedan ${leaving} cambios`} sin subir (¿sin conexión?). Si cierras sesión ahora se pierden.
          </p>
          <div className="confirm__actions">
            <Button variant="secondary" onClick={() => setLeaving('idle')}>
              Esperar
            </Button>
            <Button variant="danger" onClick={() => leave(true)}>
              Cerrar sesión igual
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="ghost" block onClick={() => leave()} disabled={leaving === 'busy'}>
          <Icon name="logout" size={16} />
          {leaving === 'busy' ? 'Cerrando…' : 'Cerrar sesión'}
        </Button>
      )}
      <p className="field__hint">Al cerrar sesión se borran los datos de este dispositivo; siguen guardados en tu cuenta.</p>
    </div>
  );
}

function timeAgo(t: number) {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return 'ahora';
  const m = Math.round(s / 60);
  if (m < 60) return `hace ${m} min`;
  return `hace ${Math.round(m / 60)} h`;
}

function authMessage(e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  if (/rate limit|security purposes|too many/i.test(msg)) return 'Pediste muchos códigos seguidos. Espera un momento y vuelve a intentar.';
  if (/expired|invalid/i.test(msg)) return 'El código no es válido o ya venció. Pide uno nuevo.';
  if (/signups not allowed/i.test(msg)) return 'Ese correo no tiene cuenta en Durgo.';
  if (/fetch|network/i.test(msg)) return 'Sin conexión. Revisa tu internet.';
  return msg;
}
