import 'dotenv/config';
import { defineConfig } from 'prisma/config';

// Внешняя база: схемой владеет другая система, поэтому миграций здесь нет
export default defineConfig({
  schema: 'market/schema.prisma',
  datasource: { url: process.env.MARKET_DATABASE_URL ?? '' },
});
