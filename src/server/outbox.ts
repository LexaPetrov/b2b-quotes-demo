import { z } from 'zod';
import { db, type Tx } from './db';
import { OutOfStockError, reserveStock } from './warehouse';

/**
 * Очередь задач для внешних систем (transactional outbox).
 *
 * Склад живёт в другой базе, поэтому одной транзакцией принять КП и зарезервировать
 * товар нельзя. Вместо этого вместе с принятием КП записывается задача, а обработчик
 * выполняет её отдельно и повторяет при сбое.
 */
const RESERVE_STOCK = 'RESERVE_STOCK';
const reservePayload = z.object({ shipmentId: z.string() });

const MAX_ATTEMPTS = 8;
const LOCK_MS = 60_000;

type Job = { id: string; type: string; payload: unknown; attempts: number };

export const enqueueReservation = (tx: Tx, shipmentId: string) =>
  tx.outboxJob.create({ data: { type: RESERVE_STOCK, payload: { shipmentId } } });

/** Берёт задачи так, чтобы два обработчика не получили одну и ту же. */
const claimJobs = (limit: number) => db.$queryRaw<Job[]>`
  UPDATE "OutboxJob"
  SET "lockedUntil" = now() AT TIME ZONE 'UTC' + make_interval(secs => ${LOCK_MS / 1000}),
      attempts = attempts + 1
  WHERE id IN (
    SELECT id FROM "OutboxJob"
    WHERE "doneAt" IS NULL
      AND attempts < ${MAX_ATTEMPTS}
      AND "runAt" <= now() AT TIME ZONE 'UTC'
      AND ("lockedUntil" IS NULL OR "lockedUntil" < now() AT TIME ZONE 'UTC')
    ORDER BY "runAt"
    LIMIT ${limit}
    FOR UPDATE SKIP LOCKED
  )
  RETURNING id, type, payload, attempts`;

/** 5 с, 10 с, 20 с… не больше часа. */
export const retryDelayMs = (attempt: number) => Math.min(5_000 * 2 ** (attempt - 1), 3_600_000);

export async function processOutbox(limit = 10): Promise<number> {
  const jobs = await claimJobs(limit);
  for (const job of jobs) {
    try {
      if (job.type !== RESERVE_STOCK) throw new Error(`Неизвестный тип задачи: ${job.type}`);
      await reserveForShipment(job.id, reservePayload.parse(job.payload).shipmentId);
    } catch (error) {
      console.error(`Задача ${job.id}, попытка ${job.attempts}:`, error);
      await db.outboxJob.update({
        where: { id: job.id },
        data: {
          lockedUntil: null,
          runAt: new Date(Date.now() + retryDelayMs(job.attempts)),
          lastError: error instanceof Error ? error.message.slice(0, 500) : 'Неизвестная ошибка',
        },
      });
    }
  }
  return jobs.length;
}

async function reserveForShipment(jobId: string, shipmentId: string) {
  const shipment = await db.shipment.findUniqueOrThrow({
    where: { id: shipmentId },
    include: { request: { include: { items: true } } },
  });

  let missing: string | null = null;
  try {
    await reserveStock(shipment.id, shipment.request.items);
  } catch (error) {
    // Нехватка товара — это ответ склада, а не сбой: повторять автоматически незачем
    if (!(error instanceof OutOfStockError)) throw error;
    missing = shipment.request.items.find((item) => item.sku === error.sku)?.name ?? error.sku;
  }

  await db.$transaction([
    db.shipment.updateMany({
      where: { id: shipmentId, status: 'PENDING' },
      data: { status: missing ? 'OUT_OF_STOCK' : 'RESERVED' },
    }),
    db.auditEvent.create({
      data: {
        requestId: shipment.requestId,
        message: missing ? `Склад: не хватает товара «${missing}»` : 'Склад: товар зарезервирован',
      },
    }),
    db.outboxJob.update({ where: { id: jobId }, data: { doneAt: new Date(), lockedUntil: null } }),
  ]);
}
