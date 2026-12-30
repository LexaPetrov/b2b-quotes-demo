import { afterAll, beforeAll, expect, it } from 'vitest';
import type { Actor } from '@/lib/permissions';
import { auth } from '@/server/auth';
import { db } from '@/server/db';
import { limitRate } from '@/server/rate-limit';
import { createUser, setUserActive } from '@/server/users';
import { createActor, resetApp } from './helpers';

let admin: Actor;

beforeAll(async () => {
  await resetApp();
  admin = await createActor('ADMIN');
});

afterAll(() => db.$disconnect());

const input = {
  name: 'Новый менеджер',
  email: 'New.Manager@test.local',
  password: 'long-enough-password',
  role: 'MANAGER' as const,
  companyId: null,
};

const signIn = (password: string) =>
  auth().api.signInEmail({ body: { email: 'new.manager@test.local', password } });

it('созданный администратором пользователь входит через better-auth', async () => {
  await createUser(admin, input);
  expect((await signIn(input.password)).user.email).toBe('new.manager@test.local');
  await expect(signIn('wrong-password')).rejects.toThrow();
  await expect(createUser(admin, input)).rejects.toThrow('уже есть');
});

it('отключение сразу завершает сеансы', async () => {
  const user = await db.user.findUniqueOrThrow({ where: { email: 'new.manager@test.local' } });
  expect(await db.session.count({ where: { userId: user.id } })).toBeGreaterThan(0);
  await setUserActive(admin, user.id, false);
  expect(await db.session.count({ where: { userId: user.id } })).toBe(0);
  await expect(setUserActive(admin, admin.id, false)).rejects.toThrow('самого себя');
});

it('самостоятельная регистрация закрыта', async () => {
  await expect(
    auth().api.signUpEmail({ body: { name: 'X', email: 'x@test.local', password: 'long-enough-password' } }),
  ).rejects.toThrow();
});

it('клиенту нужна компания, а управлять пользователями может только администратор', async () => {
  await expect(createUser(admin, { ...input, email: 'c@test.local', role: 'CLIENT' })).rejects.toThrow('Компания');
  await expect(createUser(await createActor('MANAGER'), { ...input, email: 'm@test.local' })).rejects.toThrow(
    'Недостаточно прав',
  );
});

it('подбор пароля не обойти параллельными запросами', async () => {
  const results = await Promise.allSettled(Array.from({ length: 20 }, () => limitRate('test', 5, 60)));
  expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(5);
});
