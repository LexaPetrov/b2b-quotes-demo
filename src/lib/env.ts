import { z } from 'zod';

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  MARKET_DATABASE_URL: z.string().min(1),
  WAREHOUSE_DATABASE_URL: z.string().min(1),
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.url(),
  S3_ENDPOINT: z.url(),
  S3_REGION: z.string().min(1),
  S3_BUCKET: z.string().min(1),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
});

let cached: z.infer<typeof schema> | undefined;

/** Проверяем при первом обращении, а не при импорте: сборке Next.js секреты не нужны. */
export function env() {
  if (cached) return cached;
  const result = schema.safeParse(process.env);
  if (!result.success) {
    const names = result.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Проверьте переменные окружения: ${names}`);
  }
  return (cached = result.data);
}
