import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { Card } from '../data/types';
import { addDays, dayOfMonth, shortDate } from './dates';

export const isNative = Capacitor.isNativePlatform();

/** Meses hacia adelante que se dejan programados. Se reprograman cada vez que abres la app o cambias una tarjeta. */
const MONTHS_AHEAD = 6;
const HOUR = 9;

export async function notificationsAllowed() {
  if (!isNative) return false;
  const { display } = await LocalNotifications.checkPermissions();
  return display === 'granted';
}

export async function askNotifications() {
  if (!isNative) return false;
  const { display } = await LocalNotifications.requestPermissions();
  return display === 'granted';
}

/**
 * Programa en el sistema los avisos de pago de cada tarjeta de crédito: uno `remindDays` antes
 * y otro el día límite, a las 9:00. Llegan aunque Durgo esté cerrado o el teléfono se reinicie.
 */
export async function syncNativeReminders(cards: Card[], now = new Date()) {
  if (!isNative || !(await notificationsAllowed())) return;

  const pending = await LocalNotifications.getPending();
  if (pending.notifications.length) await LocalNotifications.cancel({ notifications: pending.notifications.map((n) => ({ id: n.id })) });

  const notifications: Parameters<typeof LocalNotifications.schedule>[0]['notifications'] = [];
  let id = 1;
  for (const card of cards) {
    if (card.kind !== 'credit' || !card.credit || card.remindDays <= 0) continue;
    const name = `${card.name}${card.last4 ? ` •${card.last4}` : ''}`;
    for (let k = 0; k <= MONTHS_AHEAD; k++) {
      const pay = dayOfMonth(now.getFullYear(), now.getMonth() + k, card.credit.payDay);
      const before = addDays(pay, -card.remindDays);
      const items: [Date, string, string][] = [
        [before, `Pago de ${name} ${card.remindDays === 1 ? 'mañana' : `en ${card.remindDays} días`}`, `Fecha límite: ${shortDate(pay)}.`],
        [pay, `Hoy vence el pago de ${name}`, 'Si ya pagaste, regístralo en Durgo.'],
      ];
      for (const [date, title, body] of items) {
        const at = new Date(date.getFullYear(), date.getMonth(), date.getDate(), HOUR);
        if (at <= now) continue;
        notifications.push({ id: id++, title, body, schedule: { at, allowWhileIdle: true }, smallIcon: 'ic_stat_durgo' });
      }
    }
  }
  if (notifications.length) await LocalNotifications.schedule({ notifications });
}
