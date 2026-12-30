import { warehouseDb } from './db';

export class OutOfStockError extends Error {
  override name = 'OutOfStockError';
  constructor(readonly sku: string) {
    super(`Недостаточно товара ${sku}`);
  }
}

export const getCatalog = () => warehouseDb.product.findMany({ orderBy: { name: 'asc' } });

/** Свободный остаток по всем складам: в наличии минус резерв. */
export async function getAvailableStock(skus: string[]): Promise<Map<string, number>> {
  if (skus.length === 0) return new Map();
  const rows = await warehouseDb.stock.groupBy({
    by: ['sku'],
    where: { sku: { in: skus } },
    _sum: { onHand: true, reserved: true },
  });
  return new Map(rows.map((row) => [row.sku, (row._sum.onHand ?? 0) - (row._sum.reserved ?? 0)]));
}

/**
 * Резервирует товар: всё или ничего.
 *
 * Ключ делает вызов идемпотентным. Если склад уже ответил, но ответ потерялся
 * и задача запустилась снова, второй раз товар не спишется.
 */
export async function reserveStock(
  key: string,
  items: { sku: string; quantity: number }[],
): Promise<'reserved' | 'already_reserved'> {
  return warehouseDb.$transaction(async (tx) => {
    const inserted = await tx.$executeRaw`
      INSERT INTO reservations (key) VALUES (${key}) ON CONFLICT (key) DO NOTHING`;
    if (inserted === 0) return 'already_reserved';

    // Блокируем строки всегда в одном порядке, иначе два заказа могут ждать друг друга
    const sorted = [...items].sort((a, b) => (a.sku < b.sku ? -1 : 1));
    for (const { sku, quantity } of sorted) {
      const rows = await tx.$queryRaw<{ warehouse_code: string; available: number }[]>`
        SELECT warehouse_code, on_hand - reserved AS available
        FROM stock WHERE sku = ${sku}
        ORDER BY warehouse_code
        FOR UPDATE`;

      let left = quantity;
      for (const row of rows) {
        const take = Math.min(left, row.available);
        if (take <= 0) continue;
        await tx.$executeRaw`
          UPDATE stock SET reserved = reserved + ${take}
          WHERE sku = ${sku} AND warehouse_code = ${row.warehouse_code}`;
        await tx.$executeRaw`
          INSERT INTO reservation_lines (reservation_key, sku, warehouse_code, quantity)
          VALUES (${key}, ${sku}, ${row.warehouse_code}, ${take})`;
        left -= take;
      }
      // Исключение откатывает и частичный резерв, и сам ключ: позже можно повторить
      if (left > 0) throw new OutOfStockError(sku);
    }
    return 'reserved';
  });
}
