export type CardKind = 'credit' | 'debit' | 'wallet' | 'cash';

export type RateKind = 'EA' | 'MV';

/** Cuota de manejo mensual. */
export interface HandlingFee {
  /** none: no cobra. fixed: siempre la misma. waiver: se exonera si compras al menos `threshold` en el ciclo. */
  mode: 'none' | 'fixed' | 'waiver';
  amount: number;
  threshold: number;
}

export interface CreditInfo {
  /** Cupo total aprobado. */
  limit: number;
  /** Día del mes en que corta (1–31). */
  cutDay: number;
  /** Día del mes límite de pago (1–31). */
  payDay: number;
  /** Tasa de interés en porcentaje (p. ej. 28.5). null = sin dato. */
  rate: number | null;
  rateKind: RateKind;
  /**
   * card: tarjeta de crédito (por defecto, también en las tarjetas anteriores).
   * loan: crédito o préstamo sin tarjeta (Addi, Sistecrédito, Brilla, Solventa, rotativos, adelantos de nómina).
   *   No tiene corte: el ciclo va de un pago al siguiente (cutDay = payDay) y se paga por cuotas (`deferred`).
   */
  type?: 'card' | 'loan';
  /** Diferidos y rediferidos que se cobran en cuotas fijas. Ausente en tarjetas anteriores = ninguno. */
  deferred?: Deferred[];
}

/**
 * Deuda diferida a cuotas (un rediferido, una compra grande a 24 meses…).
 * Su saldo ya está dentro de la deuda de la tarjeta: aquí solo se lleva la cuota de cada mes.
 */
export interface Deferred {
  id: string;
  label: string;
  /** Cuota mensual que cobra el banco (capital + intereses), tal como sale en el extracto. */
  installment: number;
  /** Número de cuotas del plan. */
  total: number;
  /** Mes (YYYY-MM) del pago en que se cobra la última cuota. */
  lastMonth: string;
  /** Compra a cuotas registrada en Durgo: el movimiento de la compra (no suma entera al pago mínimo). */
  movementId?: string;
  /** Valor de esa compra cuando se armó el plan. */
  price?: number;
}

export interface Card {
  id: string;
  kind: CardKind;
  name: string;
  /** Banco o entidad (Bancolombia, Nequi…). */
  issuer: string;
  last4: string;
  /** Foto de la tarjeta (data URL JPEG recortada a proporción de tarjeta). */
  photo: string | null;
  /** Índice de color para la tarjeta generada cuando no hay foto. */
  color: number;
  /**
   * Saldo de apertura. En crédito es la deuda; en las demás, el dinero disponible.
   * Saldo actual = base + efecto de todos los movimientos.
   */
  baseBalance: number;
  credit: CreditInfo | null;
  fee: HandlingFee;
  /** Días antes del pago para avisar. 0 = sin recordatorio. */
  remindDays: number;
  createdAt: string;
  /** Último cambio hecho en un dispositivo (ISO). En conflictos gana el más reciente. */
  updatedAt: string;
  order: number;
  /** Ruta de la foto en la nube; null si no hay foto o si la foto local aún no se sube. */
  photoPath: string | null;
}

/**
 * expense: compra o gasto. income: ingreso (en crédito, abono).
 * payment: en crédito, pago a la tarjeta; en una cuenta, salida para pagar una tarjeta (no es gasto).
 * refund: devolución de una compra. adjust: corrección del saldo; su `amount` lleva signo.
 * transfer: una pata de una transferencia entre tus tarjetas/cuentas; `amount` con signo:
 *   − sale dinero de esta tarjeta/cuenta, + entra (en crédito, entrar baja la deuda).
 * La interfaz solo ofrece Gasto, Ingreso y Transferencia; payment/adjust siguen por compatibilidad.
 */
export type MovementKind = 'expense' | 'income' | 'payment' | 'refund' | 'adjust' | 'transfer';

export interface Movement {
  id: string;
  cardId: string;
  /** expense: compra o gasto. income: ingreso o abono. payment: pago a la tarjeta de crédito. */
  kind: MovementKind;
  /** Id de categoría (ver data/categories.ts) o null si no tiene. */
  category: string | null;
  /** Une los movimientos de una misma transferencia (origen, destino y comisión). */
  linkId: string | null;
  /** Positivo; el signo lo da `kind`. En `adjust` y `transfer` lleva signo (ver MovementKind). */
  amount: number;
  description: string;
  /** Fecha local YYYY-MM-DD. */
  date: string;
  createdAt: string;
  updatedAt: string;
}

/** Categoría creada por la persona. Se guarda su id (uuid) en Movement.category. */
export interface CustomCategory {
  id: string;
  /** Gasto (también sirve para devoluciones) o ingreso. */
  kind: 'expense' | 'income';
  label: string;
  /** Nombre de un ícono de components/Icon. */
  icon: string;
  /** Tono pastel 0-7 (tokens --cN-*). */
  tone: number;
  createdAt: string;
  updatedAt: string;
}

/**
 * Gasto que se repite cada mes el mismo día (suscripciones: Netflix, Spotify, gimnasio…).
 * Durgo registra solo el movimiento de cada mes cuando llega su fecha.
 */
export interface Recurring {
  id: string;
  cardId: string;
  amount: number;
  description: string;
  category: string | null;
  /** Día del mes (1–31; en meses más cortos, el último día). */
  day: number;
  /** Mes (YYYY-MM) del primer cobro. */
  startMonth: string;
  /** Último mes (YYYY-MM) ya registrado: lo siguiente se genera desde el mes después. */
  throughMonth: string;
  /** false = pausada o cancelada: no se registran más meses. */
  active: boolean;
  /** Movimiento con el que se creó (el primer mes). */
  firstMovementId: string | null;
  createdAt: string;
  updatedAt: string;
}
