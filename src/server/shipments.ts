import type { ShipmentStatus } from '@/generated/app/enums';
import { AppError, ForbiddenError, NotFoundError } from '@/lib/errors';
import { type Actor, can, companyScope } from '@/lib/permissions';
import { db } from './db';
import { enqueueReservation } from './outbox';

export const listShipments = (actor: Actor) =>
  db.shipment.findMany({
    where: { request: companyScope(actor) },
    orderBy: { number: 'desc' },
    take: 100,
    include: { request: { select: { id: true, number: true, company: { select: { name: true } } } } },
  });

/** Куда можно перевести отгрузку вручную. Резерв ставит только ответ склада. */
export const nextShipmentStatus: Partial<Record<ShipmentStatus, { to: ShipmentStatus; action: string }>> = {
  RESERVED: { to: 'SHIPPED', action: 'Отгрузить' },
  SHIPPED: { to: 'DELIVERED', action: 'Отметить доставку' },
  OUT_OF_STOCK: { to: 'PENDING', action: 'Повторить резерв' },
};

const messages: Partial<Record<ShipmentStatus, string>> = {
  SHIPPED: 'Товар отгружен',
  DELIVERED: 'Товар доставлен',
  PENDING: 'Запрошен повторный резерв',
};

export async function advanceShipment(actor: Actor, id: string, from: ShipmentStatus) {
  if (!can(actor, 'shipment:manage')) throw new ForbiddenError();
  const next = nextShipmentStatus[from];
  if (!next) throw new AppError('Для этого статуса нет следующего шага');

  await db.$transaction(async (tx) => {
    // Условие по текущему статусу: двойной клик не выполнит шаг дважды
    const { count } = await tx.shipment.updateMany({ where: { id, status: from }, data: { status: next.to } });
    if (count === 0) throw new AppError('Статус отгрузки уже изменился, обновите страницу');
    const shipment = await tx.shipment.findUnique({ where: { id } });
    if (!shipment) throw new NotFoundError();
    if (next.to === 'PENDING') await enqueueReservation(tx, id);
    await tx.auditEvent.create({
      data: { requestId: shipment.requestId, actorId: actor.id, message: messages[next.to] ?? next.to },
    });
  });
}
