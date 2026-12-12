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

export type MovementKind = 'expense' | 'income' | 'payment';

export interface Movement {
  id: string;
  cardId: string;
  /** expense: compra o gasto. income: ingreso o abono. payment: pago a la tarjeta de crédito. */
  kind: MovementKind;
  /** Siempre positivo; el signo lo da `kind`. */
  amount: number;
  description: string;
  /** Fecha local YYYY-MM-DD. */
  date: string;
  createdAt: string;
  updatedAt: string;
}
