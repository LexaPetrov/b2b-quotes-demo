import type { QuoteStatus, RequestStatus, Role, ShipmentStatus } from '@/generated/app/enums';

export type Tone = 'gray' | 'blue' | 'amber' | 'green' | 'red';
type Label = { text: string; tone: Tone };

export const requestStatus: Record<RequestStatus, Label> = {
  NEW: { text: 'Новая', tone: 'blue' },
  IN_REVIEW: { text: 'В работе', tone: 'blue' },
  QUOTED: { text: 'Есть предложение', tone: 'amber' },
  NEGOTIATION: { text: 'Торг', tone: 'amber' },
  ACCEPTED: { text: 'Согласована', tone: 'green' },
  DECLINED: { text: 'Отклонена клиентом', tone: 'red' },
  CANCELLED: { text: 'Отменена', tone: 'gray' },
};

export const quoteStatus: Record<QuoteStatus, Label> = {
  SENT: { text: 'Ждёт ответа', tone: 'amber' },
  COUNTERED: { text: 'Клиент торгуется', tone: 'amber' },
  ACCEPTED: { text: 'Принято', tone: 'green' },
  DECLINED: { text: 'Отклонено', tone: 'red' },
};

export const shipmentStatus: Record<ShipmentStatus, Label> = {
  PENDING: { text: 'Резервируем товар', tone: 'blue' },
  RESERVED: { text: 'Товар в резерве', tone: 'green' },
  OUT_OF_STOCK: { text: 'Не хватает на складе', tone: 'red' },
  SHIPPED: { text: 'В пути', tone: 'blue' },
  DELIVERED: { text: 'Доставлена', tone: 'green' },
};

export const roleName: Record<Role, string> = {
  CLIENT: 'Клиент',
  MANAGER: 'Менеджер',
  ADMIN: 'Администратор',
};

const dateTime = new Intl.DateTimeFormat('ru-RU', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Europe/Moscow',
});
const date = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeZone: 'Europe/Moscow' });

export const formatDateTime = (value: Date) => dateTime.format(value);
export const formatDate = (value: Date) => date.format(value);
