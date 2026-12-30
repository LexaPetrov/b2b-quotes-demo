'use server';

import { APIError } from 'better-auth/api';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { ActionState } from '@/components/action-form';
import { AppError } from '@/lib/errors';
import { auth } from '@/server/auth';
import { db } from '@/server/db';
import { limitRate } from '@/server/rate-limit';

export async function signIn(_state: ActionState, data: FormData): Promise<ActionState> {
  const email = String(data.get('email') ?? '').trim().toLowerCase();
  const password = String(data.get('password') ?? '');
  try {
    await limitRate(`sign-in:${email}`, 10, 900);
    await auth().api.signInEmail({ body: { email, password }, headers: await headers() });
  } catch (error) {
    if (error instanceof AppError) return { error: error.message };
    if (!(error instanceof APIError)) throw error;
    return { error: 'Неверная почта или пароль' };
  }
  // Пароль верный, поэтому причину можно назвать
  const user = await db.user.findUnique({ where: { email }, select: { isActive: true } });
  if (!user?.isActive) return { error: 'Доступ отключён. Обратитесь к администратору' };
  redirect('/requests');
}

export async function signOut() {
  await auth().api.signOut({ headers: await headers() });
  redirect('/login');
}
