import type { IconName } from '../components/Icon';
import type { CustomCategory, MovementKind } from './types';
import { SERVICES, type Service } from './services';

export interface Category {
  /** Identificador estable: es lo que se guarda en el movimiento. No cambiarlo. */
  id: string;
  label: string;
  icon: IconName;
  /** Tono pastel (0-7) de los tokens --cN-*. */
  tone: number;
  /** Ejemplos para ayudar a elegir. */
  hint?: string;
  /** Creada por la persona (se puede editar y eliminar). */
  custom?: boolean;
  /** Si usa el logo de un servicio (Netflix, Spotify…) en vez de un ícono. */
  service?: Service;
}

/** Ícono guardado como "svc:<id>" = logo de ese servicio. */
export const SERVICE_ICON_PREFIX = 'svc:';
export const serviceFromIcon = (icon: string) =>
  icon.startsWith(SERVICE_ICON_PREFIX) ? (SERVICES.find((s) => s.id === icon.slice(SERVICE_ICON_PREFIX.length)) ?? null) : null;

/** Íconos que se ofrecen al crear una categoría. */
export const CATEGORY_ICONS: IconName[] = [
  'utensils', 'cup', 'cart', 'bag', 'car', 'bolt', 'home', 'heart', 'sparkle', 'film', 'book', 'send', 'paw', 'gift',
  'repeat', 'briefcase', 'star', 'shield', 'laptop', 'trendingUp', 'tag', 'transfer', 'percent', 'receipt', 'wallet',
  'cash', 'card', 'scissors', 'camera', 'bell', 'calendar', 'chart', 'layers', 'cloud', 'mail', 'more',
];

export const toCategory = (c: CustomCategory): Category => ({
  id: c.id,
  label: c.label,
  icon: (CATEGORY_ICONS as string[]).includes(c.icon) ? (c.icon as IconName) : 'tag',
  tone: Math.min(7, Math.max(0, c.tone | 0)),
  custom: true,
  service: serviceFromIcon(c.icon) ?? undefined,
});

export const EXPENSE_CATEGORIES: Category[] = [
  { id: 'food', label: 'Comida', icon: 'utensils', tone: 0, hint: 'Restaurantes, domicilios, almuerzos' },
  { id: 'drinks', label: 'Bebidas', icon: 'cup', tone: 4, hint: 'Café, bar, jugos' },
  { id: 'groceries', label: 'Mercado', icon: 'cart', tone: 5, hint: 'Supermercado, tienda, plaza' },
  { id: 'subscriptions', label: 'Suscripción', icon: 'repeat', tone: 2, hint: 'Netflix, Spotify, apps' },
  { id: 'shopping', label: 'Compras', icon: 'bag', tone: 1, hint: 'Ropa, tecnología, artículos' },
  { id: 'transport', label: 'Transporte', icon: 'car', tone: 3, hint: 'Taxi, gasolina, peajes, parqueadero' },
  { id: 'bills', label: 'Servicios', icon: 'bolt', tone: 6, hint: 'Luz, agua, gas, internet, celular' },
  { id: 'home', label: 'Hogar', icon: 'home', tone: 7, hint: 'Arriendo, administración, arreglos' },
  { id: 'health', label: 'Salud', icon: 'heart', tone: 1, hint: 'Medicina, citas, droguería' },
  { id: 'personal', label: 'Cuidado personal', icon: 'sparkle', tone: 2, hint: 'Peluquería, gimnasio, belleza' },
  { id: 'fun', label: 'Ocio y planes', icon: 'film', tone: 0, hint: 'Cine, conciertos, juegos' },
  { id: 'education', label: 'Educación', icon: 'book', tone: 3, hint: 'Cursos, libros, matrícula' },
  { id: 'travel', label: 'Viajes', icon: 'send', tone: 5, hint: 'Vuelos, hoteles' },
  { id: 'pets', label: 'Mascotas', icon: 'paw', tone: 4, hint: 'Comida, veterinario' },
  { id: 'gifts', label: 'Regalos', icon: 'gift', tone: 1 },
  { id: 'fees', label: 'Comisiones', icon: 'percent', tone: 7, hint: 'Cajero, cuota de manejo, 4x1000' },
  { id: 'other', label: 'Otros', icon: 'more', tone: 7 },
];

export const INCOME_CATEGORIES: Category[] = [
  { id: 'salary', label: 'Salario', icon: 'briefcase', tone: 5, hint: 'Nómina, sueldo' },
  { id: 'extra', label: 'Extra', icon: 'star', tone: 6, hint: 'Horas extra, bonos, primas' },
  { id: 'subsidy', label: 'Subsidio', icon: 'shield', tone: 3, hint: 'Subsidios y auxilios' },
  { id: 'freelance', label: 'Freelance', icon: 'laptop', tone: 2, hint: 'Honorarios, proyectos' },
  { id: 'returns', label: 'Inversiones', icon: 'trendingUp', tone: 5, hint: 'Intereses, inversiones' },
  { id: 'sales', label: 'Ventas', icon: 'tag', tone: 0 },
  { id: 'transfer_in', label: 'Te enviaron', icon: 'transfer', tone: 7, hint: 'Dinero que te enviaron' },
  { id: 'gift_in', label: 'Regalo', icon: 'gift', tone: 1 },
  { id: 'other_in', label: 'Otros', icon: 'more', tone: 7 },
];

const BY_ID = new Map([...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES].map((c) => [c.id, c]));

/** Busca entre las categorías base y las creadas por la persona. */
export function categoryById(id: string | null | undefined, custom: CustomCategory[] = []): Category | null {
  if (!id) return null;
  const base = BY_ID.get(id);
  if (base) return base;
  const own = custom.find((c) => c.id === id);
  return own ? toCategory(own) : null;
}

/** Las de la persona primero (las creó por algo), luego las base. */
export function allCategories(kind: 'expense' | 'income', custom: CustomCategory[] = []): Category[] {
  const own = custom.filter((c) => c.kind === kind).map(toCategory);
  return [...own, ...(kind === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES)];
}

/**
 * Categorías que aplican a cada tipo de movimiento.
 * Las devoluciones usan las de gasto (para descontarlas de la misma categoría).
 * Pagos, abonos a crédito y ajustes no llevan categoría.
 */
export function categoriesFor(kind: MovementKind, credit: boolean, custom: CustomCategory[] = []): Category[] {
  if (kind === 'expense' || kind === 'refund') return allCategories('expense', custom);
  if (kind === 'income' && !credit) return allCategories('income', custom);
  return [];
}
