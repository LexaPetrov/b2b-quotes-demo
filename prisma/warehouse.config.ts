import 'dotenv/config';
import { defineConfig } from 'prisma/config';

// Внешняя база: схемой владеет другая система, поэтому миграций здесь нет
export default defineConfig({
  schema: 'warehouse/schema.prisma',
  datasource: { url: process.env.WAREHOUSE_DATABASE_URL ?? '' },
});
