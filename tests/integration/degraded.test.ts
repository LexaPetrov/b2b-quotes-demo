import { afterAll, beforeEach, expect, it, vi } from 'vitest';
import { db, warehouseDb } from '@/server/db';
import * as market from '@/server/market';
import { createRequest, getItemInsights, getRequest } from '@/server/requests';
import * as warehouse from '@/server/warehouse';
import { createActor, resetApp } from './helpers';

vi.mock('@/server/market', { spy: true });
vi.mock('@/server/warehouse', { spy: true });

beforeEach(resetApp);
afterAll(() => Promise.all([db.$disconnect(), warehouseDb.$disconnect()]));

it('заявка открывается, даже если внешние базы не отвечают', async () => {
  const client = await createActor('CLIENT');
  const manager = await createActor('MANAGER');
  const { id } = await createRequest(client, { comment: '', items: [{ sku: 'GLV-NIT-M', quantity: 1 }] });

  vi.mocked(market.getMarketPrices).mockRejectedValueOnce(new Error('timeout'));
  vi.mocked(warehouse.getAvailableStock).mockRejectedValueOnce(new Error('timeout'));
  const { insights, unavailable } = await getItemInsights(manager, await getRequest(manager, id));

  expect(unavailable).toEqual(['склад', 'рыночные цены']);
  expect(insights.get('GLV-NIT-M')?.market).toBeUndefined();
});
