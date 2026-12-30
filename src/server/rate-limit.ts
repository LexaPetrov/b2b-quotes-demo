import { AppError } from '@/lib/errors';
import { db } from './db';

/**
 * Счётчик попыток в базе: работает и при нескольких копиях приложения.
 * Одна команда SQL, поэтому параллельные запросы не проскочат мимо лимита.
 */
export async function limitRate(key: string, max: number, windowSec: number) {
  const [row] = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimit" (key, count, "resetAt")
    VALUES (${key}, 1, now() + make_interval(secs => ${windowSec}))
    ON CONFLICT (key) DO UPDATE SET
      count     = CASE WHEN "RateLimit"."resetAt" < now() THEN 1 ELSE "RateLimit".count + 1 END,
      "resetAt" = CASE WHEN "RateLimit"."resetAt" < now()
                       THEN now() + make_interval(secs => ${windowSec}) ELSE "RateLimit"."resetAt" END
    RETURNING count`;
  if ((row?.count ?? 0) > max) throw new AppError('Слишком много попыток. Подождите несколько минут');
}
