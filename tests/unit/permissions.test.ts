import { expect, it } from 'vitest';
import { can, companyScope } from '@/lib/permissions';

it('клиент не видит остатки и не отправляет КП', () => {
  expect(can({ role: 'CLIENT' }, 'stock:view')).toBe(false);
  expect(can({ role: 'CLIENT' }, 'quote:send')).toBe(false);
});

it('сотрудник не отвечает на КП вместо клиента', () => {
  expect(can({ role: 'MANAGER' }, 'quote:reply')).toBe(false);
  expect(can({ role: 'ADMIN' }, 'quote:reply')).toBe(false);
});

it('пользователями управляет только администратор', () => {
  expect(can({ role: 'MANAGER' }, 'user:manage')).toBe(false);
  expect(can({ role: 'ADMIN' }, 'user:manage')).toBe(true);
});

it('клиент ограничен своей компанией, а без компании не видит ничего', () => {
  expect(companyScope({ role: 'CLIENT', companyId: 'a' })).toEqual({ companyId: 'a' });
  expect(companyScope({ role: 'CLIENT', companyId: null })).toEqual({ companyId: '__none__' });
  expect(companyScope({ role: 'MANAGER', companyId: null })).toEqual({});
});
