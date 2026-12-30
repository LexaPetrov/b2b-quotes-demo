import 'server-only';
import { ZodError } from 'zod';
import type { ActionState } from '@/components/action-form';
import { AppError } from '@/lib/errors';

/** Пользователь видит только понятные ошибки, остальное уходит в журнал. */
export async function runAction(action: () => Promise<unknown>): Promise<ActionState> {
  try {
    await action();
    return {};
  } catch (error) {
    if (error instanceof AppError) return { error: error.message };
    if (error instanceof ZodError) return { error: error.issues[0]?.message ?? 'Проверьте поля формы' };
    console.error('Ошибка действия:', error);
    return { error: 'Не получилось выполнить действие. Попробуйте ещё раз' };
  }
}
