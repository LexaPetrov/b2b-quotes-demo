import 'server-only';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { type Actor, can, type Permission } from '@/lib/permissions';
import { auth } from './auth';
import { db } from './db';

/**
 * Роль и компания каждый раз читаются из базы, а не из сессии:
 * отключённый пользователь теряет доступ сразу, а не когда истечёт cookie.
 */
export const getActor = cache(async (): Promise<Actor | null> => {
  // Сначала заголовки: по ним Next.js понимает, что страницу нельзя собрать заранее
  const requestHeaders = await headers();
  const session = await auth().api.getSession({ headers: requestHeaders });
  if (!session) return null;
  return db.user.findFirst({
    where: { id: session.user.id, isActive: true },
    select: { id: true, name: true, email: true, role: true, companyId: true },
  });
});

export async function requireActor(permission?: Permission): Promise<Actor> {
  const actor = await getActor();
  if (!actor) redirect('/login');
  if (permission && !can(actor, permission)) redirect('/requests');
  return actor;
}
