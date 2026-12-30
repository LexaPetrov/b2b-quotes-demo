import pg from 'pg';
import type { Role } from '@/generated/app/enums';
import type { Actor } from '@/lib/permissions';
import { db } from '@/server/db';

/** Склад создаёт не приложение, поэтому его данные тест готовит правами администратора. */
export async function resetWarehouse(stock: { sku: string; warehouse: string; onHand: number }[]) {
  const host = new URL(process.env.WAREHOUSE_DATABASE_URL!).host;
  const client = new pg.Client(`postgresql://postgres:postgres@${host}/warehouse_test`);
  await client.connect();
  try {
    await client.query('TRUNCATE reservation_lines, reservations, stock');
    for (const row of stock) {
      await client.query('INSERT INTO stock (sku, warehouse_code, on_hand) VALUES ($1, $2, $3)', [
        row.sku,
        row.warehouse,
        row.onHand,
      ]);
    }
  } finally {
    await client.end();
  }
}

export async function resetApp() {
  await db.$executeRaw`TRUNCATE "OutboxJob", "Shipment", "AuditEvent", "Attachment", "QuoteItem", "Quote",
    "RequestItem", "Request", "RateLimit", "Session", "Account", "User", "Company" CASCADE`;
}

let counter = 0;

export async function createActor(role: Role): Promise<Actor> {
  const n = ++counter;
  const company =
    role === 'CLIENT' ? await db.company.create({ data: { name: `Компания ${n}`, taxId: `tax-${n}` } }) : null;
  return db.user.create({
    data: { name: `Пользователь ${n}`, email: `user${n}@test.local`, role, companyId: company?.id },
    select: { id: true, name: true, email: true, role: true, companyId: true },
  });
}
