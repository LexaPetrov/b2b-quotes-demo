import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@/generated/app/client';
import { PrismaClient as MarketClient } from '@/generated/market/client';
import { PrismaClient as WarehouseClient } from '@/generated/warehouse/client';
import { env } from '@/lib/env';

/**
 * Клиент создаётся при первом обращении и переживает горячую перезагрузку:
 * иначе в разработке каждое сохранение файла открывало бы новый пул соединений.
 */
function lazy<T extends object>(key: string, create: () => T): T {
  const store = globalThis as unknown as Record<string, T | undefined>;
  return new Proxy({} as T, {
    get(_, property) {
      const client = (store[key] ??= create());
      const value = Reflect.get(client, property, client);
      return typeof value === 'function' ? value.bind(client) : value;
    },
  });
}

const adapter = (connectionString: string, max: number) =>
  new PrismaPg({ connectionString, max, connectionTimeoutMillis: 5_000 });

/** Основная база приложения. */
export const db = lazy(
  '__quotesDb',
  () => new PrismaClient({ adapter: adapter(env().DATABASE_URL, 10) }),
);

/** Рыночные цены, внешняя система. Только чтение. */
export const marketDb = lazy(
  '__marketDb',
  () => new MarketClient({ adapter: adapter(env().MARKET_DATABASE_URL, 3) }),
);

/** Склад, внешняя система. */
export const warehouseDb = lazy(
  '__warehouseDb',
  () => new WarehouseClient({ adapter: adapter(env().WAREHOUSE_DATABASE_URL, 5) }),
);

export type Tx = Parameters<Parameters<PrismaClient['$transaction']>[0]>[0];
