import { create } from 'zustand';
import type { Card, CustomCategory, Movement, MovementKind } from '../data/types';

/** Qué abre la hoja de movimiento: uno existente para editar o uno nuevo con tarjeta/tipo sugeridos. */
export type MovementSheetState = { movement: Movement } | { cardId?: string; kind?: MovementKind; /** Destino sugerido de una transferencia (p. ej. la tarjeta a pagar). */ toId?: string };

/** Hoja de categoría: editar una propia o crear una nueva (opcionalmente avisando el id creado). */
export type CategorySheetState = { category: CustomCategory } | { kind: 'expense' | 'income'; onCreated?: (id: string) => void };

export interface Toast {
  id: number;
  text: string;
  tone?: 'ok' | 'info';
  action?: { label: string; run: () => void };
}

interface UIState {
  movementSheet: MovementSheetState | null;
  /** `loan`: abrir el formulario de una cuenta nueva ya como crédito o préstamo. */
  cardSheet: { card: Card | null; loan?: boolean } | null;
  accountOpen: boolean;
  cashOpen: boolean;
  /** Importar extracto (con la cuenta sugerida). */
  importSheet: { cardId?: string } | null;
  categorySheet: CategorySheetState | null;
  toasts: Toast[];
  openMovement: (s?: MovementSheetState) => void;
  closeMovement: () => void;
  openCard: (card?: Card | null, opts?: { loan?: boolean }) => void;
  closeCard: () => void;
  setAccount: (open: boolean) => void;
  setCash: (open: boolean) => void;
  openImport: (cardId?: string) => void;
  closeImport: () => void;
  openCategory: (s: CategorySheetState) => void;
  closeCategory: () => void;
  toast: (t: Omit<Toast, 'id'>) => void;
  dismiss: (id: number) => void;
}

let seq = 0;

export const useUI = create<UIState>((set, get) => ({
  movementSheet: null,
  cardSheet: null,
  accountOpen: false,
  cashOpen: false,
  importSheet: null,
  categorySheet: null,
  toasts: [],
  openMovement: (s = {}) => set({ movementSheet: s }),
  closeMovement: () => set({ movementSheet: null }),
  openCard: (card = null, opts) => set({ cardSheet: { card, loan: opts?.loan } }),
  closeCard: () => set({ cardSheet: null }),
  setAccount: (accountOpen) => set({ accountOpen }),
  setCash: (cashOpen) => set({ cashOpen }),
  openImport: (cardId) => set({ importSheet: { cardId } }),
  closeImport: () => set({ importSheet: null }),
  openCategory: (categorySheet) => set({ categorySheet }),
  closeCategory: () => set({ categorySheet: null }),
  toast: (t) => {
    const id = ++seq;
    // Uno a la vez: el nuevo reemplaza al anterior para no apilar avisos.
    set({ toasts: [{ ...t, id }] });
    setTimeout(() => get().dismiss(id), t.action ? 6000 : 3500);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })),
}));

/** Última tarjeta usada para registrar, para proponerla la próxima vez. */
const LAST_CARD = 'durgo:last-card';
export const lastCard = () => localStorage.getItem(LAST_CARD);
export const rememberCard = (id: string) => localStorage.setItem(LAST_CARD, id);
