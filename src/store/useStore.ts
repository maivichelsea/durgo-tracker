import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import { del, get, set } from 'idb-keyval';
import type { Card, CustomCategory, Movement, Deferred, Recurring } from '../data/types';
import { today } from '../lib/dates';
import { baseForTarget, currentBalance, purchasePlan, shiftMonth } from '../lib/finance';
import { occurrenceDate, occurrenceId, pendingMonths, recurringOf } from '../lib/recurring';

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

export type Table = 'cards' | 'movements' | 'categories' | 'recurring';

export type CardInput = Omit<Card, 'id' | 'createdAt' | 'updatedAt' | 'order' | 'baseBalance' | 'photoPath'> & {
  /** Saldo actual que escribió la persona (en crédito: deuda actual). */
  balance: number;
};

export type MovementInput = Omit<Movement, 'id' | 'createdAt' | 'updatedAt'>;

export type CategoryInput = Omit<CustomCategory, 'id' | 'createdAt' | 'updatedAt'>;

export type RecurringInput = Pick<Recurring, 'cardId' | 'amount' | 'description' | 'category' | 'day' | 'active'>;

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

export const EMPTY_SYNC: SyncMeta = { userId: null, dirty: {}, tombstones: {}, cursors: { cards: null, movements: null, categories: null, recurring: null } };

interface State {
  cards: Card[];
  movements: Movement[];
  /** Categorías creadas por la persona. */
  categories: CustomCategory[];
  /** Gastos que se repiten cada mes (suscripciones). */
  recurring: Recurring[];
  hydrated: boolean;
  /** Último día (YYYY-MM-DD) en que se mostró una notificación del sistema. */
  lastNotified: string | null;
  sync: SyncMeta;

  addCard: (input: CardInput) => string;
  /** Id de la cuenta de efectivo; la crea (en $0) si aún no existe. */
  ensureCash: () => string;
  /** Si cambia el saldo (sin cambiar el tipo), se registra un ajuste con la diferencia en vez de reescribir el historial. */
  updateCard: (id: string, input: CardInput) => void;
  removeCard: (id: string) => void;
  moveCard: (id: string, dir: -1 | 1) => void;
  /** Reemplaza los diferidos de una tarjeta de crédito. */
  setDeferred: (cardId: string, deferred: Deferred[]) => void;
  /**
   * Cuotas de una compra en tarjeta o crédito: 1 quita el plan; más de 1 lo crea o lo actualiza.
   * Si nada cambió (mismas cuotas, valor y fecha), conserva la cuota que hayas ajustado a mano.
   */
  setInstallments: (movementId: string, count: number) => void;
  addMovement: (input: MovementInput) => string;
  updateMovement: (id: string, input: MovementInput) => void;
  /** Elimina el movimiento y, si es parte de una transferencia, todas sus partes. Devuelve lo eliminado (para deshacer). */
  removeMovement: (id: string) => Movement[];
  /** Deshace una eliminación: vuelve a crear los movimientos con el mismo id (sin duplicarlos al sincronizar). */
  restoreMovements: (ms: Movement[]) => void;
  addCategory: (input: CategoryInput) => string;
  updateCategory: (id: string, input: CategoryInput) => void;
  /** Elimina la categoría y deja sin categoría sus movimientos. Devuelve lo necesario para deshacer. */
  removeCategory: (id: string) => { category: CustomCategory; movementIds: string[] } | null;
  restoreCategory: (category: CustomCategory, movementIds: string[]) => void;
  setLastNotified: (day: string) => void;
  /** Convierte un gasto en suscripción: desde su mes, se registra solo cada mes el mismo día. */
  startRecurring: (movementId: string) => string | null;
  updateRecurring: (id: string, input: RecurringInput) => void;
  /** Borra la suscripción; los meses ya registrados se quedan. */
  removeRecurring: (id: string) => Recurring | null;
  restoreRecurring: (r: Recurring) => void;
  /** Registra los meses de suscripción que ya llegaron. Devuelve los ids de los movimientos creados. */
  runRecurring: (todayIso?: string) => string[];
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
      categories: [],
      recurring: [],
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
      setDeferred: (cardId, deferred) =>
        setState((s) => {
          const c = s.cards.find((x) => x.id === cardId);
          if (!c?.credit) return s;
          const next: Card = { ...c, credit: { ...c.credit, deferred }, updatedAt: now() };
          return { cards: s.cards.map((x) => (x.id === cardId ? next : x)), sync: markDirty(s, [[cardId, 'cards']]) };
        }),
      setInstallments: (movementId, count) =>
        setState((s) => {
          const m = s.movements.find((x) => x.id === movementId);
          const entries: [string, Table][] = [];
          let existing: Deferred | undefined;
          // Se quita el plan de donde esté (la compra pudo cambiar de tarjeta).
          let cards = s.cards.map((c) => {
            const found = c.credit?.deferred?.find((d) => d.movementId === movementId);
            if (!found) return c;
            existing = found;
            entries.push([c.id, 'cards']);
            return { ...c, credit: { ...c.credit!, deferred: c.credit!.deferred!.filter((d) => d !== found) }, updatedAt: now() };
          });
          const card = m && cards.find((c) => c.id === m.cardId);
          if (m && card?.kind === 'credit' && card.credit && m.kind === 'expense' && count > 1) {
            const fresh = purchasePlan(card, m, count, existing?.id ?? uid());
            const same = existing && existing.total === count && existing.price === fresh.price && existing.lastMonth === fresh.lastMonth;
            const plan = same ? { ...existing!, label: fresh.label } : fresh;
            cards = cards.map((c) => (c.id === card.id ? { ...c, credit: { ...c.credit!, deferred: [...(c.credit!.deferred ?? []), plan] }, updatedAt: now() } : c));
            if (!entries.some(([id]) => id === card.id)) entries.push([card.id, 'cards']);
          }
          if (!entries.length) return s;
          return { cards, sync: markDirty(s, entries) };
        }),
      ensureCash: () => {
        const existing = sortedCards(getState().cards).find((c) => c.kind === 'cash');
        if (existing) return existing.id;
        return getState().addCard({
          kind: 'cash',
          name: 'Efectivo',
          issuer: '',
          last4: '',
          photo: null,
          color: 6,
          balance: 0,
          credit: null,
          fee: { mode: 'none', amount: 0, threshold: 0 },
          remindDays: 0,
        });
      },
      updateCard: (id, { balance, ...input }) =>
        setState((s) => {
          const c = s.cards.find((x) => x.id === id);
          if (!c) return s;
          const t = now();
          const next: Card = { ...c, ...input, updatedAt: t };
          // Foto nueva o quitada: hay que subirla (o dejar de apuntar a la vieja).
          if (input.photo !== c.photo) next.photoPath = null;
          let movements = s.movements;
          const entries: [string, Table][] = [[id, 'cards']];
          if (input.kind !== c.kind) {
            // Cambió el tipo: el sentido de los movimientos cambia, así que se recalcula la base.
            next.baseBalance = baseForTarget(next, s.movements, balance);
          } else {
            const diff = Math.round(balance - currentBalance(c, s.movements));
            if (diff !== 0) {
              const adj: Movement = {
                id: uid(),
                cardId: id,
                kind: 'adjust',
                amount: diff,
                description: 'Ajuste de saldo',
                category: null,
                linkId: null,
                date: today(),
                createdAt: t,
                updatedAt: t,
              };
              movements = [...s.movements, adj];
              entries.push([adj.id, 'movements']);
            }
          }
          return { cards: s.cards.map((x) => (x.id === id ? next : x)), movements, sync: markDirty(s, entries) };
        }),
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
            recurring: s.recurring.filter((r) => {
              if (r.cardId !== id) return true;
              tombstones[r.id] = { table: 'recurring', at };
              delete dirty[r.id];
              return false;
            }),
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

      addMovement: (input) => {
        const id = uid();
        const t = now();
        setState((s) => ({ movements: [...s.movements, { ...input, id, createdAt: t, updatedAt: t }], sync: markDirty(s, [[id, 'movements']]) }));
        return id;
      },
      updateMovement: (id, input) =>
        setState((s) => ({
          movements: s.movements.map((m) => (m.id === id ? { ...m, ...input, updatedAt: now() } : m)),
          sync: markDirty(s, [[id, 'movements']]),
        })),
      removeMovement: (id) => {
        const target = getState().movements.find((m) => m.id === id);
        if (!target) return [];
        const gone = target.linkId ? getState().movements.filter((m) => m.linkId === target.linkId) : [target];
        setState((s) => {
          const at = now();
          const dirty = { ...s.sync.dirty };
          const tombstones = { ...s.sync.tombstones };
          for (const m of gone) {
            delete dirty[m.id];
            tombstones[m.id] = { table: 'movements', at };
          }
          const ids = new Set(gone.map((m) => m.id));
          return { movements: s.movements.filter((m) => !ids.has(m.id)), sync: { ...s.sync, dirty, tombstones } };
        });
        return gone;
      },
      restoreMovements: (ms) =>
        setState((s) => {
          const t = now();
          const back = ms.filter((m) => !s.movements.some((x) => x.id === m.id) && s.cards.some((c) => c.id === m.cardId));
          if (!back.length) return s;
          const tombstones = { ...s.sync.tombstones };
          const dirty = { ...s.sync.dirty };
          for (const m of back) {
            delete tombstones[m.id];
            dirty[m.id] = 'movements';
          }
          return { movements: [...s.movements, ...back.map((m) => ({ ...m, updatedAt: t }))], sync: { ...s.sync, tombstones, dirty } };
        }),
      addCategory: (input) => {
        const id = uid();
        const t = now();
        setState((s) => ({ categories: [...s.categories, { ...input, id, createdAt: t, updatedAt: t }], sync: markDirty(s, [[id, 'categories']]) }));
        return id;
      },
      updateCategory: (id, input) =>
        setState((s) => ({
          categories: s.categories.map((c) => (c.id === id ? { ...c, ...input, updatedAt: now() } : c)),
          sync: markDirty(s, [[id, 'categories']]),
        })),
      removeCategory: (id) => {
        const category = getState().categories.find((c) => c.id === id);
        if (!category) return null;
        const movementIds = getState().movements.filter((m) => m.category === id).map((m) => m.id);
        setState((s) => {
          const t = now();
          const ids = new Set(movementIds);
          const dirty = { ...s.sync.dirty };
          delete dirty[id];
          for (const mid of movementIds) dirty[mid] = 'movements';
          return {
            categories: s.categories.filter((c) => c.id !== id),
            movements: s.movements.map((m) => (ids.has(m.id) ? { ...m, category: null, updatedAt: t } : m)),
            sync: { ...s.sync, dirty, tombstones: { ...s.sync.tombstones, [id]: { table: 'categories', at: t } } },
          };
        });
        return { category, movementIds };
      },
      restoreCategory: (category, movementIds) =>
        setState((s) => {
          if (s.categories.some((c) => c.id === category.id)) return s;
          const t = now();
          const ids = new Set(movementIds);
          const tombstones = { ...s.sync.tombstones };
          delete tombstones[category.id];
          const dirty: SyncMeta['dirty'] = { ...s.sync.dirty, [category.id]: 'categories' };
          // Solo se devuelve la categoría a los movimientos que siguen sin una.
          const movements = s.movements.map((m) => {
            if (!ids.has(m.id) || m.category) return m;
            dirty[m.id] = 'movements';
            return { ...m, category: category.id, updatedAt: t };
          });
          return { categories: [...s.categories, { ...category, updatedAt: t }], movements, sync: { ...s.sync, dirty, tombstones } };
        }),
      startRecurring: (movementId) => {
        const m = getState().movements.find((x) => x.id === movementId);
        if (!m || m.kind !== 'expense') return null;
        const existing = recurringOf(m, getState().recurring);
        if (existing) {
          if (!existing.active) getState().updateRecurring(existing.id, { ...existing, active: true });
          return existing.id;
        }
        const id = uid();
        const t = now();
        const month = m.date.slice(0, 7);
        const r: Recurring = {
          id,
          cardId: m.cardId,
          amount: m.amount,
          description: m.description,
          category: m.category,
          day: Number(m.date.slice(8, 10)),
          startMonth: month,
          throughMonth: month,
          active: true,
          firstMovementId: m.id,
          createdAt: t,
          updatedAt: t,
        };
        setState((s) => ({ recurring: [...s.recurring, r], sync: markDirty(s, [[id, 'recurring']]) }));
        return id;
      },
      updateRecurring: (id, input) =>
        setState((s) => {
          const r = s.recurring.find((x) => x.id === id);
          if (!r) return s;
          // Solo los campos editables: el avance de meses (throughMonth) lo lleva runRecurring.
          const { cardId, amount, description, category, day, active } = input;
          const next: Recurring = { ...r, cardId, amount, description, category, day, active, updatedAt: now() };
          // Al reanudar no se cobran de golpe los meses en pausa: se sigue desde el mes actual.
          if (!r.active && input.active) {
            const cur = today().slice(0, 7);
            const curDate = occurrenceDate(next.day, cur);
            const resume = curDate <= today() ? cur : shiftMonth(cur, -1);
            if (resume > next.throughMonth) next.throughMonth = shiftMonth(resume, -1);
          }
          return { recurring: s.recurring.map((x) => (x.id === id ? next : x)), sync: markDirty(s, [[id, 'recurring']]) };
        }),
      removeRecurring: (id) => {
        const r = getState().recurring.find((x) => x.id === id) ?? null;
        if (!r) return null;
        setState((s) => {
          const dirty = { ...s.sync.dirty };
          delete dirty[id];
          return {
            recurring: s.recurring.filter((x) => x.id !== id),
            sync: { ...s.sync, dirty, tombstones: { ...s.sync.tombstones, [id]: { table: 'recurring', at: now() } } },
          };
        });
        return r;
      },
      restoreRecurring: (r) =>
        setState((s) => {
          if (s.recurring.some((x) => x.id === r.id)) return s;
          const tombstones = { ...s.sync.tombstones };
          delete tombstones[r.id];
          const next = { ...r, updatedAt: now() };
          return { recurring: [...s.recurring, next], sync: { ...markDirty(s, [[r.id, 'recurring']]), tombstones } };
        }),
      runRecurring: (todayIso = today()) => {
        const s = getState();
        const cardIds = new Set(s.cards.map((c) => c.id));
        const have = new Set(s.movements.map((m) => m.id));
        const created: Movement[] = [];
        const advanced: Recurring[] = [];
        const t = now();
        for (const r of s.recurring) {
          if (!cardIds.has(r.cardId)) continue;
          const months = pendingMonths(r, todayIso);
          if (!months.length) continue;
          for (const month of months) {
            const id = occurrenceId(r.id, month);
            // Ya existe, o se borró a propósito: no se vuelve a crear.
            if (have.has(id) || s.sync.tombstones[id]) continue;
            const date = occurrenceDate(r.day, month);
            created.push({ id, cardId: r.cardId, kind: 'expense', amount: r.amount, description: r.description, category: r.category, linkId: null, date, createdAt: t, updatedAt: t });
          }
          advanced.push({ ...r, throughMonth: months[months.length - 1], updatedAt: t });
        }
        if (!advanced.length) return [];
        const byId = new Map(advanced.map((r) => [r.id, r]));
        setState((st) => ({
          movements: [...st.movements, ...created],
          recurring: st.recurring.map((r) => byId.get(r.id) ?? r),
          sync: markDirty(st, [...created.map((m): [string, Table] => [m.id, 'movements']), ...advanced.map((r): [string, Table] => [r.id, 'recurring'])]),
        }));
        return created.map((m) => m.id);
      },
      setLastNotified: (day) => setState({ lastNotified: day }),
    }),
    {
      name: 'durgo',
      version: 6,
      storage: createJSONStorage(() => idbStorage),
      partialize: ({ cards, movements, categories, recurring, lastNotified, sync }) => ({ cards, movements, categories, recurring, lastNotified, sync }),
      migrate: (persisted, version) => {
        const s = persisted as Partial<State>;
        if (version < 2) {
          s.cards = (s.cards ?? []).map((c) => ({ ...c, updatedAt: c.updatedAt ?? c.createdAt, photoPath: c.photoPath ?? null }));
          s.movements = (s.movements ?? []).map((m) => ({ ...m, updatedAt: m.updatedAt ?? m.createdAt }));
          s.sync = EMPTY_SYNC;
        }
        if (version < 3) {
          // Categorías: los movimientos existentes quedan sin categoría (no se inventa ninguna).
          s.movements = (s.movements ?? []).map((m) => ({ ...m, category: m.category ?? null }));
        }
        if (version < 4) {
          // Transferencias enlazadas: lo anterior no tiene enlace.
          s.movements = (s.movements ?? []).map((m) => ({ ...m, linkId: m.linkId ?? null }));
        }
        if (version < 5) {
          s.categories = s.categories ?? [];
          if (s.sync) s.sync = { ...s.sync, cursors: { ...s.sync.cursors, categories: null } };
        }
        if (version < 6) {
          s.recurring = s.recurring ?? [];
          if (s.sync) s.sync = { ...s.sync, cursors: { ...s.sync.cursors, recurring: null } };
        }
        return s as State;
      },
      onRehydrateStorage: () => () => useStore.setState({ hydrated: true }),
    },
  ),
);

export const sortedCards = (cards: Card[]) => [...cards].sort((a, b) => a.order - b.order);

/** Tarjetas y cuentas que se muestran como tarjeta (el efectivo va aparte). */
export const realCards = (cards: Card[]) => sortedCards(cards).filter((c) => c.kind !== 'cash');

/** Id provisional para elegir "Efectivo" antes de que exista su cuenta. */
export const CASH_DRAFT_ID = 'cash:new';

/** Cuenta de efectivo provisional (para el formulario); se vuelve real al guardar. */
export const cashDraft = (): Card => ({
  id: CASH_DRAFT_ID,
  kind: 'cash',
  name: 'Efectivo',
  issuer: '',
  last4: '',
  photo: null,
  color: 6,
  baseBalance: 0,
  credit: null,
  fee: { mode: 'none', amount: 0, threshold: 0 },
  remindDays: 0,
  createdAt: '',
  updatedAt: '',
  photoPath: null,
  order: Number.MAX_SAFE_INTEGER,
});
