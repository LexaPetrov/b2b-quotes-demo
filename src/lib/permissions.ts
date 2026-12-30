import type { Role } from '@/generated/app/enums';

export type Actor = {
  id: string;
  name: string;
  email: string;
  role: Role;
  companyId: string | null;
};

const rules = {
  'request:create': ['CLIENT'],
  'request:cancel': ['CLIENT'],
  'request:take': ['MANAGER', 'ADMIN'],
  'quote:send': ['MANAGER', 'ADMIN'],
  'quote:reply': ['CLIENT'],
  'stock:view': ['MANAGER', 'ADMIN'],
  'shipment:manage': ['MANAGER', 'ADMIN'],
  'user:manage': ['ADMIN'],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof rules;

export const can = (actor: Pick<Actor, 'role'>, permission: Permission) =>
  (rules[permission] as readonly Role[]).includes(actor.role);

/**
 * Какие компании видит пользователь. Условие добавляется в каждый запрос к базе,
 * поэтому чужая заявка для клиента просто не существует.
 */
export function companyScope(actor: Pick<Actor, 'role' | 'companyId'>) {
  if (actor.role !== 'CLIENT') return {};
  // Клиент без компании не должен увидеть ничего. Пустое условие показало бы всё
  return { companyId: actor.companyId ?? '__none__' };
}
