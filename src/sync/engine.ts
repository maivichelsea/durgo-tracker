import { create } from 'zustand';
import type { RealtimeChannel, Session } from '@supabase/supabase-js';
import type { Card, CustomCategory, Movement, Recurring } from '../data/types';
import { EMPTY_SYNC, useStore, type SyncMeta, type Table } from '../store/useStore';
import {
  cardToRow,
  categoryToRow,
  movementToRow,
  rowToCard,
  rowToCategory,
  rowToMovement,
  shouldApply,
  type CardRow,
  type CategoryRow,
  type MovementRow,
  recurringToRow,
  rowToRecurring,
  type RecurringRow,
} from './rows';
import { PHOTO_BUCKET, supabase } from './supabase';

export type SyncStatus = 'off' | 'syncing' | 'synced' | 'offline' | 'error';

interface SyncState {
  /** Sesión de la nube; null = sin iniciar sesión. */
  user: { id: string; email: string } | null;
  ready: boolean;
  status: SyncStatus;
  lastSync: number | null;
  error: string | null;
}

export const useSync = create<SyncState>(() => ({ user: null, ready: false, status: 'off', lastSync: null, error: null }));

const PAGE = 1000;

// ───────────── Utilidades ─────────────

const getStore = () => useStore.getState();
const setMeta = (fn: (m: SyncMeta) => SyncMeta) => useStore.setState((s) => ({ sync: fn(s.sync) }));

async function dataUrlToBlob(url: string) {
  return (await fetch(url)).blob();
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result as string);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
}

function friendly(e: unknown): string {
  const msg = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e);
  if (/categories/i.test(msg) && /does not exist|could not find the table/i.test(msg)) return 'Falta actualizar Supabase para tus categorías (supabase/migrations/003_categorias.sql).';
  if (/relation .* does not exist|could not find the table/i.test(msg)) return 'Falta crear las tablas en Supabase (supabase/schema.sql).';
  if (/category|link_id/i.test(msg) && /column|schema cache/i.test(msg)) return 'Falta actualizar Supabase (supabase/migrations/003_categorias.sql).';
  if (/violates check constraint/i.test(msg)) return 'Falta actualizar Supabase para los tipos nuevos (supabase/migrations/003_categorias.sql).';
  if (/bucket not found/i.test(msg)) return 'Falta crear el espacio de fotos en Supabase (supabase/schema.sql).';
  return msg;
}

/**
 * La tabla de suscripciones llegó después (migración 004). Si aún no existe en Supabase,
 * se sigue sincronizando lo demás y las suscripciones esperan aquí hasta que se cree.
 */
const missingTable = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === 'PGRST205' || e.code === '42P01' || /could not find the table|does not exist/i.test(e.message ?? ''));

const isOffline = (e: unknown) => !navigator.onLine || (e instanceof TypeError && /fetch|network/i.test(e.message));

// ───────────── Subir ─────────────

async function uploadPhoto(userId: string, card: Card): Promise<string> {
  const path = `${userId}/${card.id}/${Date.now()}.jpg`;
  const { error } = await supabase.storage.from(PHOTO_BUCKET).upload(path, await dataUrlToBlob(card.photo!), {
    contentType: 'image/jpeg',
    upsert: true,
  });
  if (error) throw error;
  return path;
}

async function push(userId: string) {
  const { sync } = getStore();
  const dirtyIds = Object.entries(sync.dirty);
  const tombs = Object.entries(sync.tombstones);
  if (!dirtyIds.length && !tombs.length) return;

  // Foto primero: la fila debe apuntar a una foto que ya existe.
  for (const [id, table] of dirtyIds) {
    if (table !== 'cards') continue;
    const card = getStore().cards.find((c) => c.id === id);
    if (!card?.photo || card.photoPath) continue;
    const path = await uploadPhoto(userId, card);
    const oldPhotos = await supabase.storage.from(PHOTO_BUCKET).list(`${userId}/${card.id}`);
    useStore.setState((s) => ({ cards: s.cards.map((c) => (c.id === id && c.photo === card.photo ? { ...c, photoPath: path } : c)) }));
    // Limpia fotos viejas de esa tarjeta (sin bloquear si falla).
    const stale = (oldPhotos.data ?? []).map((f) => `${userId}/${card.id}/${f.name}`).filter((p) => p !== path);
    if (stale.length) supabase.storage.from(PHOTO_BUCKET).remove(stale).catch(() => {});
  }

  // Foto instantánea de lo que se sube, para no borrar de "pendientes" algo editado durante la subida.
  const { cards, movements, categories, recurring } = getStore();
  const snapshot = new Map<string, string>();
  const recurringRows: RecurringRow[] = [];
  const recurringStamps = new Map<string, string>();
  const cardRows: CardRow[] = [];
  const movementRows: MovementRow[] = [];
  const categoryRows: CategoryRow[] = [];
  for (const [id, table] of dirtyIds) {
    if (table === 'cards') {
      const c = cards.find((x) => x.id === id);
      if (c && (!c.photo || c.photoPath)) {
        cardRows.push(cardToRow(c));
        snapshot.set(id, c.updatedAt);
      }
    } else if (table === 'categories') {
      const c = categories.find((x) => x.id === id);
      if (c) {
        categoryRows.push(categoryToRow(c));
        snapshot.set(id, c.updatedAt);
      }
    } else if (table === 'recurring') {
      const r = recurring.find((x) => x.id === id);
      if (r) {
        recurringRows.push(recurringToRow(r));
        recurringStamps.set(id, r.updatedAt);
      }
    } else {
      const m = movements.find((x) => x.id === id);
      if (m) {
        movementRows.push(movementToRow(m));
        snapshot.set(id, m.updatedAt);
      }
    }
  }

  // Categorías antes que movimientos (un movimiento puede apuntar a una categoría nueva).
  for (let i = 0; i < categoryRows.length; i += PAGE) {
    const { error } = await supabase.from('categories').upsert(categoryRows.slice(i, i + PAGE));
    if (error) throw error;
  }
  for (let i = 0; i < cardRows.length; i += PAGE) {
    const { error } = await supabase.from('cards').upsert(cardRows.slice(i, i + PAGE));
    if (error) throw error;
  }
  for (let i = 0; i < movementRows.length; i += PAGE) {
    const { error } = await supabase.from('movements').upsert(movementRows.slice(i, i + PAGE));
    if (error) throw error;
  }

  // Suscripciones: solo si la tabla ya existe en Supabase.
  let recurringReady = true;
  for (let i = 0; i < recurringRows.length; i += PAGE) {
    const { error } = await supabase.from('recurring').upsert(recurringRows.slice(i, i + PAGE));
    if (missingTable(error)) {
      recurringReady = false;
      break;
    }
    if (error) throw error;
  }
  if (recurringReady) for (const [id, at] of recurringStamps) snapshot.set(id, at);

  // Borrados: se marcan en la nube para que los otros dispositivos también los quiten.
  const doneTombs: string[] = [];
  for (const table of ['cards', 'movements', 'categories', 'recurring'] as Table[]) {
    if (table === 'recurring' && !recurringReady) continue;
    const group = tombs.filter(([, t]) => t.table === table);
    // Se agrupan por hora del borrado (al borrar una tarjeta, todos sus movimientos comparten hora).
    const byAt = new Map<string, string[]>();
    for (const [id, t] of group) byAt.set(t.at, [...(byAt.get(t.at) ?? []), id]);
    for (const [at, ids] of byAt) {
      for (let i = 0; i < ids.length; i += 200) {
        const chunk = ids.slice(i, i + 200);
        const { error } = await supabase.from(table).update({ deleted: true, updated_at: at }).in('id', chunk);
        if (table === 'recurring' && missingTable(error)) break;
        if (error) throw error;
        doneTombs.push(...chunk);
      }
    }
  }

  setMeta((m) => {
    const dirty = { ...m.dirty };
    const s = getStore();
    for (const [id, at] of snapshot) {
      const t = dirty[id];
      const cur =
        t === 'cards'
          ? s.cards.find((c) => c.id === id)
          : t === 'categories'
            ? s.categories.find((c) => c.id === id)
            : t === 'recurring'
              ? s.recurring.find((r) => r.id === id)
              : s.movements.find((x) => x.id === id);
      if (!cur || cur.updatedAt === at) delete dirty[id];
    }
    const tombstones = { ...m.tombstones };
    for (const id of doneTombs) delete tombstones[id];
    return { ...m, dirty, tombstones };
  });
}

// ───────────── Bajar ─────────────

async function fetchSince<T extends { synced_at?: string }>(table: Table, since: string | null): Promise<T[]> {
  const out: T[] = [];
  let cursor = since;
  for (;;) {
    let q = supabase.from(table).select('*').order('synced_at', { ascending: true }).limit(PAGE);
    if (cursor) q = q.gt('synced_at', cursor);
    const { data, error } = await q;
    if (error) throw error;
    out.push(...(data as T[]));
    if (!data || data.length < PAGE) return out;
    cursor = (data[data.length - 1] as T).synced_at ?? cursor;
  }
}

async function downloadPhoto(path: string): Promise<string | null> {
  const { data, error } = await supabase.storage.from(PHOTO_BUCKET).download(path);
  if (error || !data) return null;
  return blobToDataUrl(data);
}

async function pull() {
  const { cursors } = getStore().sync;
  const [cardRows, movementRows, categoryRows, recurringRows] = await Promise.all([
    fetchSince<CardRow>('cards', cursors.cards),
    fetchSince<MovementRow>('movements', cursors.movements),
    fetchSince<CategoryRow>('categories', cursors.categories ?? null),
    fetchSince<RecurringRow>('recurring', cursors.recurring ?? null).catch((e) => {
      if (missingTable(e)) return [] as RecurringRow[];
      throw e;
    }),
  ]);
  if (!cardRows.length && !movementRows.length && !categoryRows.length && !recurringRows.length) return;

  // Fotos nuevas: se bajan antes de tocar el estado para aplicarlo todo de una vez.
  const photos = new Map<string, string | null>();
  const local = new Map(getStore().cards.map((c) => [c.id, c]));
  await Promise.all(
    cardRows
      .filter((r) => !r.deleted && r.photo_path && r.photo_path !== local.get(r.id)?.photoPath)
      .map(async (r) => photos.set(r.id, await downloadPhoto(r.photo_path!))),
  );

  useStore.setState((s) => {
    const cards = new Map(s.cards.map((c) => [c.id, c]));
    const movements = new Map(s.movements.map((m) => [m.id, m]));
    const categories = new Map(s.categories.map((c) => [c.id, c]));
    const recurring = new Map(s.recurring.map((r) => [r.id, r]));
    const dirty = { ...s.sync.dirty };
    const tombstones = { ...s.sync.tombstones };

    const apply = <L extends { updatedAt: string }, R extends { id: string; updated_at: string; deleted: boolean }>(
      rows: R[],
      map: Map<string, L>,
      toLocal: (r: R, prev: L | undefined) => L,
    ) => {
      for (const r of rows) {
        const prev = map.get(r.id);
        const ok = shouldApply(r.updated_at, prev ? { updatedAt: prev.updatedAt, dirty: !!dirty[r.id] } : null, tombstones[r.id]?.at ?? null);
        if (!ok) continue;
        delete dirty[r.id];
        delete tombstones[r.id];
        if (r.deleted) map.delete(r.id);
        else map.set(r.id, toLocal(r, prev));
      }
    };

    apply<Card, CardRow>(cardRows, cards, (r, prev) => {
      const photo = !r.photo_path ? null : photos.has(r.id) ? photos.get(r.id)! : (prev?.photo ?? null);
      // Si la foto no se pudo bajar, se deja sin ruta para volver a intentarlo la próxima vez.
      return rowToCard({ ...r, photo_path: photo ? r.photo_path : null }, photo);
    });
    apply<Movement, MovementRow>(movementRows, movements, (r) => rowToMovement(r));
    apply<CustomCategory, CategoryRow>(categoryRows, categories, (r) => rowToCategory(r));
    apply<Recurring, RecurringRow>(recurringRows, recurring, (r) => rowToRecurring(r));

    const last = (rows: { synced_at?: string }[], prev: string | null) => rows[rows.length - 1]?.synced_at ?? prev;
    return {
      cards: [...cards.values()],
      movements: [...movements.values()],
      categories: [...categories.values()],
      recurring: [...recurring.values()],
      sync: {
        ...s.sync,
        dirty,
        tombstones,
        cursors: {
          cards: last(cardRows, s.sync.cursors.cards),
          movements: last(movementRows, s.sync.cursors.movements),
          categories: last(categoryRows, s.sync.cursors.categories ?? null),
          recurring: last(recurringRows, s.sync.cursors.recurring ?? null),
        },
      },
    };
  });
}

// ───────────── Ciclo ─────────────

let running = false;
let again = false;

/** Sube lo pendiente y baja lo nuevo. Si se llama mientras corre, repite al terminar. */
export async function syncNow() {
  const user = useSync.getState().user;
  if (!user || !useStore.getState().hydrated) return;
  if (running) {
    again = true;
    return;
  }
  running = true;
  useSync.setState({ status: 'syncing', error: null });
  try {
    do {
      again = false;
      await push(user.id);
      await pull();
    } while (again);
    useSync.setState({ status: 'synced', lastSync: Date.now() });
  } catch (e) {
    useSync.setState(isOffline(e) ? { status: 'offline' } : { status: 'error', error: friendly(e) });
  } finally {
    running = false;
  }
}

let timer: ReturnType<typeof setTimeout> | undefined;
export function scheduleSync(ms = 1200) {
  clearTimeout(timer);
  timer = setTimeout(syncNow, ms);
}

// ───────────── Sesión ─────────────

let channel: RealtimeChannel | null = null;
// Canal aparte: si la tabla de suscripciones aún no existe, no afecta los avisos de lo demás.
let recurringChannel: RealtimeChannel | null = null;

function listen(userId: string) {
  channel?.unsubscribe();
  recurringChannel?.unsubscribe();
  recurringChannel = supabase
    .channel(`durgo-rec-${userId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'recurring', filter: `user_id=eq.${userId}` }, () => scheduleSync(400))
    .subscribe();
  channel = supabase
    .channel(`durgo-${userId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'cards', filter: `user_id=eq.${userId}` }, () => scheduleSync(400))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'movements', filter: `user_id=eq.${userId}` }, () => scheduleSync(400))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'categories', filter: `user_id=eq.${userId}` }, () => scheduleSync(400))
    .subscribe();
}

async function waitHydrated() {
  if (useStore.getState().hydrated) return;
  await new Promise<void>((res) => {
    const off = useStore.subscribe((s) => {
      if (s.hydrated) {
        off();
        res();
      }
    });
  });
}

async function onSession(session: Session | null) {
  await waitHydrated();
  if (!session?.user) {
    channel?.unsubscribe();
    channel = null;
    recurringChannel?.unsubscribe();
    recurringChannel = null;
    useSync.setState({ user: null, status: 'off', ready: true });
    return;
  }
  const user = { id: session.user.id, email: session.user.email ?? '' };
  const prev = useSync.getState().user;
  useSync.setState({ user, ready: true });
  if (prev?.id === user.id) return;

  const { sync, cards, movements, categories, recurring } = useStore.getState();
  if (sync.userId !== user.id) {
    if (sync.userId) {
      // Los datos de este dispositivo eran de otra cuenta: empezar limpio y bajar los de esta.
      useStore.setState({ cards: [], movements: [], categories: [], recurring: [], sync: { ...EMPTY_SYNC, userId: user.id } });
    } else {
      // Primera vez con cuenta: lo que ya había aquí se sube completo.
      const dirty: SyncMeta['dirty'] = {};
      for (const c of cards) dirty[c.id] = 'cards';
      for (const m of movements) dirty[m.id] = 'movements';
      for (const c of categories) dirty[c.id] = 'categories';
      for (const r of recurring) dirty[r.id] = 'recurring';
      useStore.setState({ cards: cards.map((c) => ({ ...c, photoPath: null })), sync: { ...EMPTY_SYNC, userId: user.id, dirty } });
    }
  }
  listen(user.id);
  await syncNow();
}

let started = false;

/** Arranca la sincronización: sesión, cambios locales, volver a la app y conexión. */
export function startSync() {
  if (started) return;
  started = true;

  supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'INITIAL_SESSION') {
      // Fuera del callback: supabase-js no permite llamar a la API dentro de él.
      setTimeout(() => onSession(session), 0);
    }
  });

  // Cada cambio local deja algo pendiente: subirlo al rato.
  useStore.subscribe((s, p) => {
    if (s.sync.dirty !== p.sync.dirty || s.sync.tombstones !== p.sync.tombstones) {
      if (Object.keys(s.sync.dirty).length || Object.keys(s.sync.tombstones).length) scheduleSync();
    }
  });

  window.addEventListener('online', () => scheduleSync(300));
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && scheduleSync(300));
}

// ───────────── Acciones de cuenta ─────────────

/** Envía el correo con el enlace para entrar (crea la cuenta la primera vez). */
export async function sendLink(email: string) {
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: `${location.origin}${import.meta.env.BASE_URL}` },
  });
  if (error) throw error;
}

/**
 * Cierra sesión y borra los datos de este dispositivo (siguen guardados en la nube).
 * Primero intenta subir lo pendiente; si queda algo sin subir y no se fuerza, no cierra y devuelve cuántos quedan.
 */
export async function signOut(force = false): Promise<number> {
  await syncNow();
  const left = pendingCount();
  if (left && !force) return left;
  await supabase.auth.signOut();
  useStore.setState({ cards: [], movements: [], categories: [], sync: EMPTY_SYNC });
  return 0;
}

export function pendingCount() {
  const { dirty, tombstones } = useStore.getState().sync;
  return Object.keys(dirty).length + Object.keys(tombstones).length;
}
