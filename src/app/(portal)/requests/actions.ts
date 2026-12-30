'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import type { ActionState } from '@/components/action-form';
import type { ShipmentStatus } from '@/generated/app/enums';
import { AppError } from '@/lib/errors';
import { parseMoney } from '@/lib/money';
import { uploadAttachment } from '@/server/files';
import { processOutbox } from '@/server/outbox';
import { acceptQuote, counterQuote, declineQuote, sendQuote } from '@/server/quotes';
import { cancelRequest, createRequest, takeRequest } from '@/server/requests';
import { runAction } from '@/server/run-action';
import { requireActor } from '@/server/session';
import { advanceShipment } from '@/server/shipments';

const PRICE_PREFIX = 'price:';

function readPrices(data: FormData) {
  return [...data.entries()]
    .filter(([name]) => name.startsWith(PRICE_PREFIX))
    .map(([name, value]) => {
      const priceCents = parseMoney(String(value));
      if (!priceCents) throw new AppError(`Проверьте цену «${String(value)}»: нужна сумма в рублях`);
      return { requestItemId: name.slice(PRICE_PREFIX.length), priceCents };
    });
}

const text = (data: FormData, name: string) => String(data.get(name) ?? '');

/** Не ждём следующего запуска очереди: пробуем зарезервировать товар сразу после ответа. */
const reserveSoon = () => after(() => processOutbox().catch(console.error));

export async function submitRequest(_state: ActionState, data: FormData): Promise<ActionState> {
  const actor = await requireActor();
  const quantities = data.getAll('quantity');
  let id = '';
  const state = await runAction(async () => {
    const created = await createRequest(actor, {
      comment: text(data, 'comment'),
      items: data.getAll('sku').map((sku, i) => ({ sku: String(sku), quantity: Number(quantities[i]) })),
    });
    id = created.id;
  });
  if (state.error) return state;
  redirect(`/requests/${id}`);
}

export async function takeRequestAction(id: string): Promise<ActionState> {
  const actor = await requireActor();
  const state = await runAction(() => takeRequest(actor, id));
  revalidatePath(`/requests/${id}`);
  return state;
}

export async function cancelRequestAction(id: string): Promise<ActionState> {
  const actor = await requireActor();
  const state = await runAction(() => cancelRequest(actor, id));
  revalidatePath(`/requests/${id}`);
  return state;
}

export async function sendQuoteAction(id: string, _state: ActionState, data: FormData): Promise<ActionState> {
  const actor = await requireActor();
  const state = await runAction(() =>
    sendQuote(actor, id, {
      prices: readPrices(data),
      comment: text(data, 'comment'),
      validDays: Number(data.get('validDays')),
    }),
  );
  if (!state.error) revalidatePath(`/requests/${id}`);
  return state;
}

export async function counterQuoteAction(
  id: string,
  quoteId: string,
  _state: ActionState,
  data: FormData,
): Promise<ActionState> {
  const actor = await requireActor();
  const state = await runAction(() =>
    counterQuote(actor, id, { quoteId, prices: readPrices(data), reply: text(data, 'reply') }),
  );
  if (!state.error) revalidatePath(`/requests/${id}`);
  return state;
}

export async function acceptQuoteAction(id: string, quoteId: string): Promise<ActionState> {
  const actor = await requireActor();
  const state = await runAction(() => acceptQuote(actor, id, quoteId));
  if (!state.error) {
    reserveSoon();
    revalidatePath(`/requests/${id}`);
  }
  return state;
}

export async function declineQuoteAction(id: string, quoteId: string): Promise<ActionState> {
  const actor = await requireActor();
  const state = await runAction(() => declineQuote(actor, id, quoteId));
  if (!state.error) revalidatePath(`/requests/${id}`);
  return state;
}

export async function uploadAction(id: string, _state: ActionState, data: FormData): Promise<ActionState> {
  const actor = await requireActor();
  const file = data.get('file');
  const state = await runAction(async () => {
    if (!(file instanceof File)) throw new AppError('Выберите файл');
    await uploadAttachment(actor, id, file);
  });
  if (!state.error) revalidatePath(`/requests/${id}`);
  return state;
}

export async function advanceShipmentAction(
  shipmentId: string,
  from: ShipmentStatus,
): Promise<ActionState> {
  const actor = await requireActor();
  const state = await runAction(() => advanceShipment(actor, shipmentId, from));
  if (!state.error) {
    if (from === 'OUT_OF_STOCK') reserveSoon();
    revalidatePath('/', 'layout');
  }
  return state;
}
