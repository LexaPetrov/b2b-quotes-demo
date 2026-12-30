import { z } from 'zod';
import { type RequestStatus, RequestStatus as Statuses } from '@/generated/app/enums';
import { AppError, ForbiddenError, NotFoundError } from '@/lib/errors';
import { type Actor, can, companyScope } from '@/lib/permissions';
import { db, type Tx } from './db';
import { getMarketPrices } from './market';
import { getAvailableStock, getCatalog } from './warehouse';

export const PAGE_SIZE = 20;

export const createRequestSchema = z.object({
  comment: z.string().trim().max(2000),
  items: z
    .array(z.object({ sku: z.string().min(1), quantity: z.int().min(1).max(100_000) }))
    .min(1, 'Добавьте хотя бы один товар')
    .max(50)
    .refine((items) => new Set(items.map((item) => item.sku)).size === items.length, {
      message: 'Товар указан дважды: объедините строки',
    }),
});

/** Заявки, по которым товар ещё может понадобиться. */
const OPEN_STATUSES: RequestStatus[] = ['NEW', 'IN_REVIEW', 'QUOTED', 'NEGOTIATION'];

export async function createRequest(actor: Actor, input: z.infer<typeof createRequestSchema>) {
  if (!can(actor, 'request:create') || !actor.companyId) throw new ForbiddenError();
  const { comment, items } = createRequestSchema.parse(input);

  const catalog = new Map((await getCatalog()).map((product) => [product.sku, product]));
  const lines = items.map(({ sku, quantity }) => {
    const product = catalog.get(sku);
    if (!product) throw new AppError(`Товара ${sku} нет в каталоге`);
    return { sku, quantity, name: product.name, unit: product.unit };
  });

  return db.request.create({
    data: {
      comment: comment || null,
      companyId: actor.companyId,
      createdById: actor.id,
      items: { create: lines },
      events: { create: { actorId: actor.id, message: 'Заявка создана' } },
    },
    select: { id: true, number: true },
  });
}

export async function listRequests(
  actor: Actor,
  filter: { status?: string; before?: number } = {},
) {
  const status = Object.values(Statuses).find((value) => value === filter.status);
  const rows = await db.request.findMany({
    where: {
      ...companyScope(actor),
      ...(status && { status }),
      // Курсор вместо OFFSET: дальние страницы открываются так же быстро, как первая
      ...(filter.before && { number: { lt: filter.before } }),
    },
    orderBy: { number: 'desc' },
    take: PAGE_SIZE + 1,
    include: {
      company: { select: { name: true } },
      manager: { select: { name: true } },
      _count: { select: { items: true } },
    },
  });
  const items = rows.slice(0, PAGE_SIZE);
  return { items, nextBefore: rows.length > PAGE_SIZE ? items.at(-1)?.number : undefined };
}

export async function getRequest(actor: Actor, id: string) {
  const request = await db.request.findFirst({
    where: { id, ...companyScope(actor) },
    include: {
      company: { select: { name: true, taxId: true } },
      createdBy: { select: { name: true } },
      manager: { select: { name: true } },
      items: { orderBy: { name: 'asc' } },
      quotes: { orderBy: { version: 'desc' }, include: { items: true, createdBy: { select: { name: true } } } },
      attachments: { orderBy: { createdAt: 'desc' }, include: { uploadedBy: { select: { name: true } } } },
      events: { orderBy: { createdAt: 'desc' }, include: { actor: { select: { name: true } } } },
      shipment: true,
    },
  });
  if (!request) throw new NotFoundError('Заявка не найдена');
  return request;
}

export type ItemInsight = {
  available: number;
  /** Сколько того же товара просят в других открытых заявках. */
  competing: number;
  market?: { minCents: number; avgCents: number; maxCents: number };
};

/** Данные трёх баз для менеджера: остатки, рынок и конкурирующие заявки. */
export async function getItemInsights(
  actor: Actor,
  request: { id: string; items: { sku: string }[] },
): Promise<{ insights: Map<string, ItemInsight>; unavailable: string[] }> {
  if (!can(actor, 'stock:view')) throw new ForbiddenError();
  const skus = request.items.map((item) => item.sku);

  // Внешняя система может не ответить. Это не повод прятать от менеджера заявку
  const [stock, market, competing] = await Promise.allSettled([
    getAvailableStock(skus),
    getMarketPrices(skus),
    db.requestItem.groupBy({
      by: ['sku'],
      where: { sku: { in: skus }, request: { id: { not: request.id }, status: { in: OPEN_STATUSES } } },
      _sum: { quantity: true },
    }),
  ]);
  if (competing.status === 'rejected') throw competing.reason;

  const unavailable: string[] = [];
  if (stock.status === 'rejected') unavailable.push('склад');
  if (market.status === 'rejected') unavailable.push('рыночные цены');

  const demand = new Map(competing.value.map((row) => [row.sku, row._sum.quantity ?? 0]));
  const insights = new Map(
    skus.map((sku) => [
      sku,
      {
        available: stock.status === 'fulfilled' ? (stock.value.get(sku) ?? 0) : 0,
        competing: demand.get(sku) ?? 0,
        market: market.status === 'fulfilled' ? market.value.get(sku) : undefined,
      },
    ]),
  );
  return { insights, unavailable };
}

/**
 * Блокирует строку заявки до конца транзакции. Все изменения статуса идут через неё,
 * поэтому два одновременных действия выполняются по очереди, а второе видит результат первого.
 */
export async function lockRequest(tx: Tx, actor: Actor, id: string) {
  await tx.$queryRaw`SELECT id FROM "Request" WHERE id = ${id} FOR UPDATE`;
  const request = await tx.request.findFirst({
    where: { id, ...companyScope(actor) },
    include: { items: true, quotes: { orderBy: { version: 'desc' }, take: 1 } },
  });
  if (!request) throw new NotFoundError('Заявка не найдена');
  return request;
}

export async function takeRequest(actor: Actor, id: string) {
  if (!can(actor, 'request:take')) throw new ForbiddenError();
  await db.$transaction(async (tx) => {
    const request = await lockRequest(tx, actor, id);
    if (request.status !== 'NEW') throw new AppError('Заявку уже взяли в работу');
    await tx.request.update({
      where: { id },
      data: {
        status: 'IN_REVIEW',
        managerId: actor.id,
        events: { create: { actorId: actor.id, message: 'Заявка взята в работу' } },
      },
    });
  });
}

export async function cancelRequest(actor: Actor, id: string) {
  if (!can(actor, 'request:cancel')) throw new ForbiddenError();
  await db.$transaction(async (tx) => {
    const request = await lockRequest(tx, actor, id);
    if (!OPEN_STATUSES.includes(request.status)) throw new AppError('Эту заявку уже нельзя отменить');
    await tx.quote.updateMany({ where: { requestId: id, status: 'SENT' }, data: { status: 'DECLINED' } });
    await tx.request.update({
      where: { id },
      data: {
        status: 'CANCELLED',
        events: { create: { actorId: actor.id, message: 'Заявка отменена' } },
      },
    });
  });
}
