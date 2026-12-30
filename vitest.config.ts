import path from 'node:path';
import { defineConfig } from 'vitest/config';

const host = process.env.TEST_DB_HOST ?? 'localhost:5544';

export default defineConfig({
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  test: {
    env: {
      DATABASE_URL: `postgresql://quotes:quotes@${host}/quotes_test`,
      MARKET_DATABASE_URL: `postgresql://market_reader:market_reader@${host}/market_test`,
      WAREHOUSE_DATABASE_URL: `postgresql://warehouse_app:warehouse_app@${host}/warehouse_test`,
      BETTER_AUTH_SECRET: 'test-secret-test-secret-test-secret-1',
      BETTER_AUTH_URL: 'http://localhost:3000',
      S3_ENDPOINT: process.env.TEST_S3_ENDPOINT ?? 'http://localhost:5545',
      S3_REGION: 'us-east-1',
      S3_BUCKET: 'quotes-test',
      S3_ACCESS_KEY_ID: 'quotes-local',
      S3_SECRET_ACCESS_KEY: 'quotes-local-secret',
    },
    projects: [
      { extends: true, test: { name: 'unit', include: ['tests/unit/**/*.test.ts'] } },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['tests/integration/**/*.test.ts'],
          globalSetup: 'tests/integration/global-setup.ts',
          // Тесты делят одну базу, поэтому файлы идут по очереди
          fileParallelism: false,
        },
      },
    ],
  },
});
