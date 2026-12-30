import { marketDb } from './db';

export type MarketPrice = { minCents: number; avgCents: number; maxCents: number; sources: number };

const WINDOW_DAYS = 30;

/** Диапазон рыночных цен за последние 30 дней по каждому товару. */
export async function getMarketPrices(skus: string[]): Promise<Map<string, MarketPrice>> {
  if (skus.length === 0) return new Map();
  const since = new Date(Date.now() - WINDOW_DAYS * 86_400_000);
  const rows = await marketDb.$queryRaw<
    { sku: string; min: number; avg: number; max: number; sources: number }[]
  >`
    SELECT sku,
           min(price_cents)::int            AS min,
           round(avg(price_cents))::int     AS avg,
           max(price_cents)::int            AS max,
           count(DISTINCT source)::int      AS sources
    FROM price_observations
    WHERE sku = ANY(${skus}) AND observed_at >= ${since}
    GROUP BY sku`;
  return new Map(
    rows.map((row) => [
      row.sku,
      { minCents: row.min, avgCents: row.avg, maxCents: row.max, sources: row.sources },
    ]),
  );
}
