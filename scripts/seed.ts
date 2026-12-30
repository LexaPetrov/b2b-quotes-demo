import 'dotenv/config';
import { hashPassword } from 'better-auth/crypto';
import type { Role } from '../src/generated/app/enums';
import { db } from '../src/server/db';
import { ensureBucket } from '../src/server/files';

// Только для локального запуска: эти учётные записи указаны в README
const DEMO_PASSWORD = 'demo-password';

const companies = [
  { name: 'Клиника «Север»', taxId: '7800000001' },
  { name: 'Медцентр «Восток»', taxId: '7700000002' },
];

const users: { email: string; name: string; role: Role; taxId?: string }[] = [
  { email: 'admin@demo.local', name: 'Анна Орлова', role: 'ADMIN' },
  { email: 'manager@demo.local', name: 'Игорь Лебедев', role: 'MANAGER' },
  { email: 'north@demo.local', name: 'Мария Соколова', role: 'CLIENT', taxId: '7800000001' },
  { email: 'east@demo.local', name: 'Павел Громов', role: 'CLIENT', taxId: '7700000002' },
];

async function waitForStorage() {
  for (let attempt = 1; ; attempt++) {
    try {
      return await ensureBucket();
    } catch (error) {
      if (attempt === 15) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
  }
}

async function main() {
  await waitForStorage();

  // Повторный запуск безопасен: существующие записи не меняются
  const companyIds = new Map<string, string>();
  for (const company of companies) {
    const { id } = await db.company.upsert({ where: { taxId: company.taxId }, create: company, update: {} });
    companyIds.set(company.taxId, id);
  }

  const password = await hashPassword(DEMO_PASSWORD);
  for (const { taxId, ...user } of users) {
    if (await db.user.findUnique({ where: { email: user.email } })) continue;
    await db.$transaction(async (tx) => {
      const { id } = await tx.user.create({
        data: { ...user, emailVerified: true, companyId: taxId ? companyIds.get(taxId) : null },
      });
      await tx.account.create({ data: { userId: id, accountId: id, providerId: 'credential', password } });
    });
  }
  console.log(`Готово. Вход: ${users.map((user) => user.email).join(', ')}. Пароль: ${DEMO_PASSWORD}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
