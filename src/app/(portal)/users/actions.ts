'use server';

import { revalidatePath } from 'next/cache';
import type { ActionState } from '@/components/action-form';
import type { Role } from '@/generated/app/enums';
import { runAction } from '@/server/run-action';
import { requireActor } from '@/server/session';
import { createUser, setUserActive } from '@/server/users';

export async function createUserAction(_state: ActionState, data: FormData): Promise<ActionState> {
  const actor = await requireActor('user:manage');
  const state = await runAction(() =>
    createUser(actor, {
      name: String(data.get('name') ?? ''),
      email: String(data.get('email') ?? ''),
      password: String(data.get('password') ?? ''),
      role: String(data.get('role')) as Role,
      companyId: String(data.get('companyId') ?? '') || null,
    }),
  );
  if (!state.error) revalidatePath('/users');
  return state;
}

export async function setUserActiveAction(id: string, isActive: boolean): Promise<ActionState> {
  const actor = await requireActor('user:manage');
  const state = await runAction(() => setUserActive(actor, id, isActive));
  if (!state.error) revalidatePath('/users');
  return state;
}
