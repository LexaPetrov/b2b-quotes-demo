import { z } from 'zod';
import { AppError, ForbiddenError } from '@/lib/errors';
import { formatMoney, sumLines } from '@/lib/money';
import { type Actor, can } from '@/lib/permissions';
import { db, type Tx } from './db';
import { enqueueReservation } from './outbox';
import { lockRequest } from './requests';

const priceSchema = z.object({
  requestItemId: z.string().min(1),
  priceCents: z.int().positive().max(1_000_000_000),
});

export const sendQuoteSchema = z.object({
  prices: z.array(priceSchema).min(1),
  comment: z.string().trim().max(2000),
  validDays: z.int().min(1).max(90),
});

export const counterQuoteSchema = z.object({
  quoteId: z.string().min(1),
  prices: z.array(priceSchema).min(1),
  reply: z.string().trim().max(2000),
});

type LockedRequest = Awaited<ReturnType<typeof lockRequest>>;

/** Цена нужна ровно на каждую позицию заявки: ни пропусков, ни чужих строк. */
function matchPrices(request: LockedRequest, prices: z.infer<typeof priceSchema>[]) {
  const byItem = new Map(prices.map((price) => [price.requestItemId, price.priceCents]));
  const lines = request.items.map((item) => {
    const priceCents = byItem.get(item.id);
    if (!priceCents) throw new AppError(`Укажите цену: ${item.name}`);
    return { requestItemId: item.id, quantity: item.quantity, priceCents };
  });
  if (byItem.size !== lines.length) throw new AppError('Состав заявки изменился, обновите страницу');
  return { lines, totalCents: sumLines(lines) };
}

/**
 * Клиент отвечает на ту версию, которую видит на экране. Если менеджер успел прислать
 * новую, ответ отклоняется: иначе можно согласиться на цену, которую не видел.
 */
function requireOpenQuote(request: LockedRequest, quoteId: string) {
  const quote = request.quotes[0];
  if (!quote || quote.id !== quoteId || quote.status !== 'SENT' || request.status !== 'QUOTED') {
    throw new AppError('Предложение уже изменилось, обновите страницу');
  }
  return quote;
}

const log = (tx: Tx, requestId: string, actor: Actor, message: string) =>
  tx.auditEvent.create({ data: { requestId, actorId: actor.id, message } });

export async function sendQuote(
  actor: Actor,
  requestId: string,
  input: z.infer<typeof sendQuoteSchema>,
) {
  if (!can(actor, 'quote:send')) throw new ForbiddenError();
  const { prices, comment, validDays } = sendQuoteSchema.parse(input);

  await db.$transaction(async (tx) => {
    const request = await lockRequest(tx, actor, requestId);
    if (request.status !== 'IN_REVIEW' && request.status !== 'NEGOTIATION') {
      throw new AppError('Сейчас нельзя отправить предложение по этой заявке');
    }
    const { lines, totalCents } = matchPrices(request, prices);
    const version = (request.quotes[0]?.version ?? 0) + 1;
    await tx.quote.create({
      data: {
        requestId,
        version,
        comment: comment || null,
        validUntil: new Date(Date.now() + validDays * 86_400_000),
        createdById: actor.id,
        items: { create: lines.map(({ requestItemId, priceCents }) => ({ requestItemId, priceCents })) },
      },
    });
    await tx.request.update({ where: { id: requestId }, data: { status: 'QUOTED', managerId: actor.id } });
    await log(tx, requestId, actor, `Отправлено КП №${version} на ${formatMoney(totalCents)}`);
  });
}

export async function counterQuote(
  actor: Actor,
  requestId: string,
  input: z.infer<typeof counterQuoteSchema>,
) {
  if (!can(actor, 'quote:reply')) throw new ForbiddenError();
  const { quoteId, prices, reply } = counterQuoteSchema.parse(input);

  await db.$transaction(async (tx) => {
    const request = await lockRequest(tx, actor, requestId);
    const quote = requireOpenQuote(request, quoteId);
    const { lines, totalCents } = matchPrices(request, prices);
    for (const { requestItemId, priceCents } of lines) {
      await tx.quoteItem.update({
        where: { quoteId_requestItemId: { quoteId, requestItemId } },
        data: { counterPriceCents: priceCents },
      });
    }
    await tx.quote.update({ where: { id: quoteId }, data: { status: 'COUNTERED', reply: reply || null } });
    await tx.request.update({ where: { id: requestId }, data: { status: 'NEGOTIATION' } });
    await log(tx, requestId, actor, `Ответ на КП №${quote.version}: предложена сумма ${formatMoney(totalCents)}`);
  });
}

/**
 * Принятие КП запускает отгрузку. Статусы, отгрузка и задача для склада
 * сохраняются одной транзакцией: не бывает принятого КП без отгрузки.
 */
export async function acceptQuote(actor: Actor, requestId: string, quoteId: string) {
  if (!can(actor, 'quote:reply')) throw new ForbiddenError();
  await db.$transaction(async (tx) => {
    const request = await lockRequest(tx, actor, requestId);
    const quote = requireOpenQuote(request, quoteId);
    if (quote.validUntil < new Date()) {
      throw new AppError('Срок предложения истёк. Попросите менеджера прислать новое');
    }
    await tx.quote.update({ where: { id: quoteId }, data: { status: 'ACCEPTED' } });
    await tx.request.update({ where: { id: requestId }, data: { status: 'ACCEPTED' } });
    const shipment = await tx.shipment.create({ data: { requestId } });
    await enqueueReservation(tx, shipment.id);
    await log(tx, requestId, actor, `КП №${quote.version} принято, создана отгрузка №${shipment.number}`);
  });
}

export async function declineQuote(actor: Actor, requestId: string, quoteId: string) {
  if (!can(actor, 'quote:reply')) throw new ForbiddenError();
  await db.$transaction(async (tx) => {
    const request = await lockRequest(tx, actor, requestId);
    const quote = requireOpenQuote(request, quoteId);
    await tx.quote.update({ where: { id: quoteId }, data: { status: 'DECLINED' } });
    await tx.request.update({ where: { id: requestId }, data: { status: 'DECLINED' } });
    await log(tx, requestId, actor, `КП №${quote.version} отклонено`);
  });
}
