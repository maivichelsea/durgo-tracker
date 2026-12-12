import { Tag, type Tone } from '../../components/ui';
import { inDays } from '../../lib/dates';
import type { DueStatus, PaymentDue } from '../../lib/finance';

const LABEL: Record<DueStatus, string> = {
  open: 'Ciclo abierto',
  none: 'Sin saldo',
  pending: 'Pendiente',
  partial: 'Abonado',
  paid: 'Pagado',
  overdue: 'Fecha pasada',
  unknown: 'Sin datos',
};

const TONE: Record<DueStatus, Tone> = {
  open: 'neutral',
  none: 'neutral',
  pending: 'neutral',
  partial: 'accent',
  paid: 'ok',
  overdue: 'warn',
  unknown: 'neutral',
};

/** Estado de un pago en palabras. Tono neutro: informa sin alarmar. */
function dueText(d: PaymentDue) {
  if (d.status === 'pending' || d.status === 'partial') return d.daysToPay === 0 ? 'Vence hoy' : `Vence ${inDays(d.daysToPay)}`;
  if (d.status === 'overdue') return `Venció ${inDays(d.daysToPay)}`;
  return LABEL[d.status];
}

export function DueTag({ due, short }: { due: PaymentDue; short?: boolean }) {
  // Pendiente cerca de la fecha: se dice cuándo vence; si no, el estado.
  const near = ((due.status === 'pending' || due.status === 'partial') && due.daysToPay <= 7) || due.status === 'overdue';
  return <Tag tone={near && due.status === 'pending' ? 'orange' : TONE[due.status]}>{near && !short ? dueText(due) : LABEL[due.status]}</Tag>;
}
