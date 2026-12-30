import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { Actor } from '@/lib/permissions';
import { db, marketDb, warehouseDb } from '@/server/db';
import { processOutbox } from '@/server/outbox';
import { acceptQuote, counterQuote, declineQuote, sendQuote } from '@/server/quotes';
import {
  cancelRequest,
  createRequest,
  getItemInsights,
  getRequest,
  listRequests,
  takeRequest,
} from '@/server/requests';
import { advanceShipment } from '@/server/shipments';
import { getAvailableStock, reserveStock } from '@/server/warehouse';
import { createActor, resetApp, resetWarehouse } from './helpers';

const GLOVES = 'GLV-NIT-M';
const MASKS = 'MSK-3L-50';

let client: Actor;
let manager: Actor;

beforeEach(async () => {
  await resetApp();
  await resetWarehouse([
    { sku: GLOVES, warehouse: 'MSK', onHand: 60 },
    { sku: GLOVES, warehouse: 'SPB', onHand: 40 },
    { sku: MASKS, warehouse: 'MSK', onHand: 500 },
  ]);
  client = await createActor('CLIENT');
  manager = await createActor('MANAGER');
});

afterAll(() => Promise.all([db.$disconnect(), marketDb.$disconnect(), warehouseDb.$disconnect()]));

/** Заявка, на которую менеджер уже прислал предложение. */
async function quotedRequest(owner = client, quantity = 80, priceCents = 60_000) {
  const { id } = await createRequest(owner, { comment: '', items: [{ sku: GLOVES, quantity }] });
  await takeRequest(manager, id);
  await sendPrice(id, priceCents);
  const request = await getRequest(owner, id);
  return { id, quoteId: request.quotes[0]!.id, itemId: request.items[0]!.id };
}

async function sendPrice(requestId: string, priceCents: number) {
  const { items } = await getRequest(manager, requestId);
  await sendQuote(manager, requestId, {
    prices: items.map((item) => ({ requestItemId: item.id, priceCents })),
    comment: '',
    validDays: 7,
  });
}

const stockOf = async (sku: string) => (await getAvailableStock([sku])).get(sku);

describe('путь заявки', () => {
  it('торг, согласие, резерв на двух складах и доставка', async () => {
    const { id, quoteId, itemId } = await quotedRequest();
    await counterQuote(client, id, {
      quoteId,
      prices: [{ requestItemId: itemId, priceCents: 55_000 }],
      reply: 'Возьмём сразу всю партию',
    });
    await sendPrice(id, 57_000);

    const negotiated = await getRequest(client, id);
    expect(negotiated.quotes.map((quote) => [quote.version, quote.status])).toEqual([
      [2, 'SENT'],
      [1, 'COUNTERED'],
    ]);
    expect(negotiated.quotes[1]!.items[0]!.counterPriceCents).toBe(55_000);

    await acceptQuote(client, id, negotiated.quotes[0]!.id);
    expect((await getRequest(client, id)).shipment?.status).toBe('PENDING');

    await processOutbox();
    const accepted = await getRequest(client, id);
    expect(accepted.status).toBe('ACCEPTED');
    expect(accepted.shipment?.status).toBe('RESERVED');
    expect(await stockOf(GLOVES)).toBe(20);

    await advanceShipment(manager, accepted.shipment!.id, 'RESERVED');
    await advanceShipment(manager, accepted.shipment!.id, 'SHIPPED');
    expect((await getRequest(client, id)).shipment?.status).toBe('DELIVERED');
  });

  it('клиент не может согласиться на устаревшее предложение', async () => {
    const { id, quoteId, itemId } = await quotedRequest();
    await counterQuote(client, id, {
      quoteId,
      prices: [{ requestItemId: itemId, priceCents: 50_000 }],
      reply: '',
    });
    await sendPrice(id, 59_000);
    await expect(acceptQuote(client, id, quoteId)).rejects.toThrow('Предложение уже изменилось');
  });

  it('просроченное предложение принять нельзя', async () => {
    const { id, quoteId } = await quotedRequest();
    await db.quote.update({ where: { id: quoteId }, data: { validUntil: new Date(Date.now() - 1000) } });
    await expect(acceptQuote(client, id, quoteId)).rejects.toThrow('Срок предложения истёк');
  });

  it('после отказа и отмены заявка закрыта', async () => {
    const declined = await quotedRequest();
    await declineQuote(client, declined.id, declined.quoteId);
    await expect(sendPrice(declined.id, 100)).rejects.toThrow('нельзя отправить предложение');

    const cancelled = await quotedRequest();
    await cancelRequest(client, cancelled.id);
    await expect(acceptQuote(client, cancelled.id, cancelled.quoteId)).rejects.toThrow('уже изменилось');
  });

  it('в предложении должны быть цены на все позиции', async () => {
    const { id } = await createRequest(client, {
      comment: '',
      items: [
        { sku: GLOVES, quantity: 1 },
        { sku: MASKS, quantity: 1 },
      ],
    });
    await takeRequest(manager, id);
    const { items } = await getRequest(manager, id);
    const [first] = items;
    const base = { comment: '', validDays: 7 };
    await expect(
      sendQuote(manager, id, { ...base, prices: [{ requestItemId: first!.id, priceCents: 100 }] }),
    ).rejects.toThrow('Укажите цену');
    await expect(
      sendQuote(manager, id, {
        ...base,
        prices: [...items.map((i) => i.id), 'foreign'].map((requestItemId) => ({ requestItemId, priceCents: 100 })),
      }),
    ).rejects.toThrow('Состав заявки изменился');
  });
});

describe('одновременные действия', () => {
  it('двойное согласие создаёт одну отгрузку', async () => {
    const { id, quoteId } = await quotedRequest();
    const results = await Promise.allSettled([1, 2, 3].map(() => acceptQuote(client, id, quoteId)));
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(await db.shipment.count()).toBe(1);
    expect(await db.outboxJob.count()).toBe(1);
  });

  it('заявку берёт в работу только один менеджер', async () => {
    const { id } = await createRequest(client, { comment: '', items: [{ sku: GLOVES, quantity: 1 }] });
    const second = await createActor('MANAGER');
    const results = await Promise.allSettled([takeRequest(manager, id), takeRequest(second, id)]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
  });

  it('последний товар не достаётся двум заказам', async () => {
    const other = await createActor('CLIENT');
    const [a, b] = [await quotedRequest(client, 80), await quotedRequest(other, 80)];
    await acceptQuote(client, a.id, a.quoteId);
    await acceptQuote(other, b.id, b.quoteId);
    await Promise.all([processOutbox(1), processOutbox(1)]);

    const statuses = (await db.shipment.findMany()).map((shipment) => shipment.status).sort();
    expect(statuses).toEqual(['OUT_OF_STOCK', 'RESERVED']);
    expect(await stockOf(GLOVES)).toBe(20);
  });

  it('встречные заказы не блокируют друг друга', async () => {
    const items = [
      { sku: GLOVES, quantity: 1 },
      { sku: MASKS, quantity: 1 },
    ];
    await Promise.all(
      Array.from({ length: 10 }, (_, i) => reserveStock(`order-${i}`, i % 2 ? items : [...items].reverse())),
    );
    expect(await stockOf(GLOVES)).toBe(90);
    expect(await stockOf(MASKS)).toBe(490);
  });
});

describe('очередь и склад', () => {
  it('повтор задачи не резервирует товар второй раз', async () => {
    const { id, quoteId } = await quotedRequest();
    await acceptQuote(client, id, quoteId);
    const { shipment } = await getRequest(client, id);
    // Склад успел ответить, но приложение упало раньше, чем сохранило результат
    await reserveStock(shipment!.id, [{ sku: GLOVES, quantity: 80 }]);
    await processOutbox();
    expect(await stockOf(GLOVES)).toBe(20);
    expect((await getRequest(client, id)).shipment?.status).toBe('RESERVED');
  });

  it('при нехватке ничего не резервирует, а после поставки резерв можно повторить', async () => {
    const { id, quoteId } = await quotedRequest(client, 150);
    await acceptQuote(client, id, quoteId);
    await processOutbox();
    const { shipment } = await getRequest(client, id);
    expect(shipment?.status).toBe('OUT_OF_STOCK');
    expect(await stockOf(GLOVES)).toBe(100);

    await resetWarehouse([{ sku: GLOVES, warehouse: 'MSK', onHand: 200 }]);
    await advanceShipment(manager, shipment!.id, 'OUT_OF_STOCK');
    await processOutbox();
    expect((await getRequest(client, id)).shipment?.status).toBe('RESERVED');
    expect(await stockOf(GLOVES)).toBe(50);
  });

  it('сбой откладывает задачу, а не теряет её', async () => {
    const job = await db.outboxJob.create({ data: { type: 'UNKNOWN', payload: {} } });
    expect(await processOutbox()).toBe(1);
    const failed = await db.outboxJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(failed).toMatchObject({ attempts: 1, doneAt: null, lockedUntil: null });
    expect(failed.runAt.getTime()).toBeGreaterThan(Date.now());
    expect(await processOutbox()).toBe(0);
  });
});

describe('доступ', () => {
  it('чужая заявка для клиента не существует', async () => {
    const { id, quoteId } = await quotedRequest();
    const stranger = await createActor('CLIENT');
    await expect(getRequest(stranger, id)).rejects.toThrow('Заявка не найдена');
    await expect(acceptQuote(stranger, id, quoteId)).rejects.toThrow('Заявка не найдена');
    expect((await listRequests(stranger)).items).toHaveLength(0);
    expect((await listRequests(client)).items).toHaveLength(1);
    expect((await listRequests(manager)).items).toHaveLength(1);
  });

  it('роль проверяется на сервере, а не только в интерфейсе', async () => {
    const { id, quoteId } = await quotedRequest();
    await expect(acceptQuote(manager, id, quoteId)).rejects.toThrow('Недостаточно прав');
    await expect(sendQuote(client, id, { prices: [], comment: '', validDays: 1 })).rejects.toThrow(
      'Недостаточно прав',
    );
    await expect(getItemInsights(client, await getRequest(client, id))).rejects.toThrow('Недостаточно прав');
  });
});

it('менеджер видит остаток, рынок и спрос из других заявок', async () => {
  const other = await createActor('CLIENT');
  await createRequest(other, { comment: '', items: [{ sku: GLOVES, quantity: 70 }] });
  const cancelled = await createRequest(other, { comment: '', items: [{ sku: GLOVES, quantity: 5 }] });
  await cancelRequest(other, cancelled.id);

  const { id } = await createRequest(client, { comment: '', items: [{ sku: GLOVES, quantity: 50 }] });
  const { insights, unavailable } = await getItemInsights(manager, await getRequest(manager, id));
  const gloves = insights.get(GLOVES)!;
  expect(unavailable).toEqual([]);
  expect(gloves).toMatchObject({ available: 100, competing: 70 });
  expect(gloves.market!.minCents).toBeLessThan(gloves.market!.avgCents);
  expect(gloves.market!.avgCents).toBeLessThan(gloves.market!.maxCents);
});

it('рыночная база доступна только на чтение', async () => {
  await expect(
    marketDb.priceObservation.create({
      data: { sku: GLOVES, source: 'test', priceCents: 1, observedAt: new Date() },
    }),
  ).rejects.toThrow();
});

it('список листается курсором без пропусков', async () => {
  for (let i = 0; i < 23; i++) {
    await createRequest(client, { comment: '', items: [{ sku: GLOVES, quantity: 1 }] });
  }
  const first = await listRequests(client);
  const second = await listRequests(client, { before: first.nextBefore });
  expect(first.items).toHaveLength(20);
  expect(second.items).toHaveLength(3);
  expect(second.nextBefore).toBeUndefined();
  expect(new Set([...first.items, ...second.items].map((request) => request.id)).size).toBe(23);
});
