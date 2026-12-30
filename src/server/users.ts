import { hashPassword } from 'better-auth/crypto';
import { z } from 'zod';
import { AppError, ForbiddenError } from '@/lib/errors';
import { type Actor, can } from '@/lib/permissions';
import { db } from './db';

export const createUserSchema = z
  .object({
    name: z.string().trim().min(2, 'Укажите имя').max(100),
    email: z.string().trim().toLowerCase().pipe(z.email('Проверьте почту')),
    password: z.string().min(10, 'Пароль не короче 10 символов').max(128),
    role: z.enum(['CLIENT', 'MANAGER', 'ADMIN']),
    companyId: z.string().nullable(),
  })
  .refine((user) => (user.role === 'CLIENT') === Boolean(user.companyId), {
    message: 'Компания нужна клиенту и только ему',
  });

export const listUsers = () =>
  db.user.findMany({
    orderBy: [{ role: 'desc' }, { name: 'asc' }],
    select: { id: true, name: true, email: true, role: true, isActive: true, company: { select: { name: true } } },
  });

export const listCompanies = () => db.company.findMany({ orderBy: { name: 'asc' } });

export async function createUser(actor: Actor, input: z.infer<typeof createUserSchema>) {
  if (!can(actor, 'user:manage')) throw new ForbiddenError();
  const { password, ...data } = createUserSchema.parse(input);
  if (await db.user.findUnique({ where: { email: data.email } })) {
    throw new AppError('Пользователь с такой почтой уже есть');
  }
  const hash = await hashPassword(password);
  await db.$transaction(async (tx) => {
    const user = await tx.user.create({ data: { ...data, emailVerified: true } });
    // В таком виде better-auth хранит вход по паролю
    await tx.account.create({
      data: { userId: user.id, accountId: user.id, providerId: 'credential', password: hash },
    });
  });
}

export async function setUserActive(actor: Actor, id: string, isActive: boolean) {
  if (!can(actor, 'user:manage')) throw new ForbiddenError();
  if (actor.id === id) throw new AppError('Нельзя отключить самого себя');
  await db.$transaction([
    db.user.update({ where: { id }, data: { isActive } }),
    ...(isActive ? [] : [db.session.deleteMany({ where: { userId: id } })]),
  ]);
}
