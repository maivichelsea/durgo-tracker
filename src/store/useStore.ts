import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import { del, get, set } from 'idb-keyval';
import type { Card, Movement } from '../data/types';
import { baseForTarget } from '../lib/finance';

/**
 * Los datos viven primero en IndexedDB del dispositivo (funciona sin internet; las fotos no caben
 * en localStorage). El motor de sync (src/sync) sube los cambios pendientes y baja los de otros dispositivos.
 */
const idbStorage: StateStorage = {
  getItem: async (name) => (await get<string>(name)) ?? null,
  setItem: (name, value) => set(name, value),
  removeItem: (name) => del(name),
};

/** UUID v4: la nube usa uuid como llave, así que el respaldo también debe serlo. */
export function uid(): string {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const now = () => new Date().toISOString();

export type Table = 'cards' | 'movements';

export type CardInput = Omit<Card, 'id' | 'createdAt' | 'updatedAt' | 'order' | 'baseBalance' | 'photoPath'> & {
  /** Saldo actual que escribió la persona (en crédito: deuda actual). */
  balance: number;
};

export type MovementInput = Omit<Movement, 'id' | 'createdAt' | 'updatedAt'>;

export interface SyncMeta {
  /** Usuario de la nube dueño de estos datos locales. null = datos solo locales. */
  userId: string | null;
  /** Registros con cambios sin subir: id → tabla. */
  dirty: Record<string, Table>;
  /** Borrados sin subir: id → tabla y hora del borrado. */
  tombstones: Record<string, { table: Table; at: string }>;
  /** Hasta dónde se ha bajado de cada tabla (synced_at del servidor). */
  cursors: Record<Table, string | null>;
}

export const EMPTY_SYNC: SyncMeta = { userId: null, dirty: {}, tombstones: {}, cursors: { cards: null, movements: null } };

interface State {
  cards: Card[];
  movements: Movement[];
  hydrated: boolean;
  /** Último día (YYYY-MM-DD) en que se mostró una notificación del sistema. */
  lastNotified: string | null;
  sync: SyncMeta;

  addCard: (input: CardInput) => string;
  updateCard: (id: string, input: CardInput) => void;
  removeCard: (id: string) => void;
  moveCard: (id: string, dir: -1 | 1) => void;
  addMovement: (input: MovementInput) => void;
  updateMovement: (id: string, input: MovementInput) => void;
  removeMovement: (id: string) => void;
  setLastNotified: (day: string) => void;
}

const markDirty = (s: State, entries: [string, Table][]): SyncMeta => ({
  ...s.sync,
  dirty: { ...s.sync.dirty, ...Object.fromEntries(entries) },
});

export const useStore = create<State>()(
  persist(
    (setState, getState) => ({
      cards: [],
      movements: [],
      hydrated: false,
      lastNotified: null,
      sync: EMPTY_SYNC,

      addCard: ({ balance, ...input }) => {
        const id = uid();
        const order = Math.max(-1, ...getState().cards.map((c) => c.order)) + 1;
        const t = now();
        const card: Card = { ...input, id, order, baseBalance: balance, createdAt: t, updatedAt: t, photoPath: null };
        setState((s) => ({ cards: [...s.cards, card], sync: markDirty(s, [[id, 'cards']]) }));
        return id;
      },
      updateCard: (id, { balance, ...input }) =>
        setState((s) => ({
          cards: s.cards.map((c) => {
            if (c.id !== id) return c;
            const next = { ...c, ...input, updatedAt: now() };
            // Foto nueva o quitada: hay que subirla (o dejar de apuntar a la vieja).
            if (input.photo !== c.photo) next.photoPath = null;
            // Si cambia el tipo, el sentido de los movimientos cambia: recalcular sobre la tarjeta nueva.
            return { ...next, baseBalance: baseForTarget(next, s.movements, balance) };
          }),
          sync: markDirty(s, [[id, 'cards']]),
        })),
      removeCard: (id) =>
        setState((s) => {
          const at = now();
          const gone = s.movements.filter((m) => m.cardId === id);
          const tombstones = { ...s.sync.tombstones, [id]: { table: 'cards' as Table, at } };
          const dirty = { ...s.sync.dirty };
          delete dirty[id];
          for (const m of gone) {
            tombstones[m.id] = { table: 'movements', at };
            delete dirty[m.id];
          }
          return {
            cards: s.cards.filter((c) => c.id !== id),
            movements: s.movements.filter((m) => m.cardId !== id),
            sync: { ...s.sync, dirty, tombstones },
          };
        }),
      moveCard: (id, dir) =>
        setState((s) => {
          const sorted = [...s.cards].sort((a, b) => a.order - b.order);
          const i = sorted.findIndex((c) => c.id === id);
          const j = i + dir;
          if (i < 0 || j < 0 || j >= sorted.length) return s;
          [sorted[i], sorted[j]] = [sorted[j], sorted[i]];
          const t = now();
          const cards = sorted.map((c, order) => (c.order === order ? c : { ...c, order, updatedAt: t }));
          return { cards, sync: markDirty(s, cards.filter((c) => c.updatedAt === t).map((c) => [c.id, 'cards'])) };
        }),

      addMovement: (input) =>
        setState((s) => {
          const id = uid();
          const t = now();
          return { movements: [...s.movements, { ...input, id, createdAt: t, updatedAt: t }], sync: markDirty(s, [[id, 'movements']]) };
        }),
      updateMovement: (id, input) =>
        setState((s) => ({
          movements: s.movements.map((m) => (m.id === id ? { ...m, ...input, updatedAt: now() } : m)),
          sync: markDirty(s, [[id, 'movements']]),
        })),
      removeMovement: (id) =>
        setState((s) => {
          const dirty = { ...s.sync.dirty };
          delete dirty[id];
          return {
            movements: s.movements.filter((m) => m.id !== id),
            sync: { ...s.sync, dirty, tombstones: { ...s.sync.tombstones, [id]: { table: 'movements', at: now() } } },
          };
        }),
      setLastNotified: (day) => setState({ lastNotified: day }),
    }),
    {
      name: 'durgo',
      version: 2,
      storage: createJSONStorage(() => idbStorage),
      partialize: ({ cards, movements, lastNotified, sync }) => ({ cards, movements, lastNotified, sync }),
      migrate: (persisted, version) => {
        const s = persisted as Partial<State>;
        if (version < 2) {
          s.cards = (s.cards ?? []).map((c) => ({ ...c, updatedAt: c.updatedAt ?? c.createdAt, photoPath: c.photoPath ?? null }));
          s.movements = (s.movements ?? []).map((m) => ({ ...m, updatedAt: m.updatedAt ?? m.createdAt }));
          s.sync = EMPTY_SYNC;
        }
        return s as State;
      },
      onRehydrateStorage: () => () => useStore.setState({ hydrated: true }),
    },
  ),
);

export const sortedCards = (cards: Card[]) => [...cards].sort((a, b) => a.order - b.order);
