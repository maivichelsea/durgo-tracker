import type { Card } from '../data/types';
import { creditCycle } from './finance';
import { pad } from './dates';

const stamp = (d: Date) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;

function event(uid: string, title: string, date: Date, day: number, remindDays: number, desc: string) {
  // Días 29–31: "el último de 28…día que exista", así en meses cortos cae el último día y no se salta.
  const byDay =
    day > 28 ? `BYMONTHDAY=${Array.from({ length: day - 27 }, (_, i) => 28 + i).join(',')};BYSETPOS=-1` : `BYMONTHDAY=${day}`;
  const lines = [
    'BEGIN:VEVENT',
    `UID:${uid}@durgo`,
    `DTSTAMP:${stamp(new Date())}T000000Z`,
    `DTSTART;VALUE=DATE:${stamp(date)}`,
    `RRULE:FREQ=MONTHLY;${byDay}`,
    `SUMMARY:${title}`,
    `DESCRIPTION:${desc}`,
  ];
  if (remindDays > 0) {
    lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${title}`, `TRIGGER:-PT${remindDays * 24 - 9}H`, 'END:VALARM');
  }
  lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${title}`, 'TRIGGER:PT9H', 'END:VALARM', 'END:VEVENT');
  return lines;
}

/**
 * Calendario con el pago y el corte mensuales de una tarjeta de crédito.
 * Al abrirlo, el calendario del teléfono o del PC crea los eventos con sus alarmas:
 * es el recordatorio que funciona aunque Durgo esté cerrado.
 */
export function creditCalendar(card: Card): string {
  const c = card.credit!;
  const { cut, pay } = creditCycle(c.cutDay, c.payDay);
  const name = `${card.name}${card.last4 ? ` •${card.last4}` : ''}`;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Durgo//Tarjetas//ES',
    'CALSCALE:GREGORIAN',
    ...event(`${card.id}-pay`, `Pagar ${name}`, pay, c.payDay, card.remindDays, 'Fecha límite de pago (Durgo)'),
    ...event(`${card.id}-cut`, `Corte ${name}`, cut, c.cutDay, 0, 'Fecha de corte (Durgo)'),
    'END:VCALENDAR',
  ];
  return lines.join('\r\n');
}

export function downloadCalendar(card: Card) {
  const blob = new Blob([creditCalendar(card)], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `durgo-${card.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
