import type { Metadata } from 'next';
import { ActionForm } from '@/components/action-form';
import { Badge } from '@/components/badge';
import { roleName } from '@/lib/labels';
import { requireActor } from '@/server/session';
import { listCompanies, listUsers } from '@/server/users';
import { createUserAction, setUserActiveAction } from './actions';

export const metadata: Metadata = { title: 'Пользователи' };

export default async function UsersPage() {
  const actor = await requireActor('user:manage');
  const [users, companies] = await Promise.all([listUsers(), listCompanies()]);

  return (
    <>
      <h1 className="mb-6">Пользователи</h1>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="card overflow-x-auto p-0 lg:col-span-2">
          <table className="table">
            <thead>
              <tr>
                <th>Имя</th>
                <th>Роль</th>
                <th>Компания</th>
                <th>Доступ</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id}>
                  <td>
                    {user.name}
                    <div className="text-xs text-slate-500">{user.email}</div>
                  </td>
                  <td>{roleName[user.role]}</td>
                  <td>{user.company?.name ?? '—'}</td>
                  <td>
                    {user.id === actor.id ? (
                      <Badge text="Это вы" tone="gray" />
                    ) : (
                      <ActionForm
                        key={String(user.isActive)}
                        action={setUserActiveAction.bind(null, user.id, !user.isActive)}
                        submit={user.isActive ? 'Отключить' : 'Включить'}
                        variant={user.isActive ? 'btn-danger' : 'btn-secondary'}
                      />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <section className="card self-start">
          <h2 className="mb-4">Новый пользователь</h2>
          <ActionForm action={createUserAction} submit="Создать">
            <label className="label" htmlFor="name">
              Имя
            </label>
            <input id="name" name="name" required minLength={2} className="field mb-3" />
            <label className="label" htmlFor="email">
              Почта
            </label>
            <input id="email" name="email" type="email" required className="field mb-3" />
            <label className="label" htmlFor="password">
              Временный пароль
            </label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="new-password"
              minLength={10}
              required
              className="field mb-3"
            />
            <label className="label" htmlFor="role">
              Роль
            </label>
            <select id="role" name="role" className="field mb-3">
              {Object.entries(roleName).map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </select>
            <label className="label" htmlFor="companyId">
              Компания (для клиента)
            </label>
            <select id="companyId" name="companyId" className="field mb-4">
              <option value="">Без компании</option>
              {companies.map((company) => (
                <option key={company.id} value={company.id}>
                  {company.name}
                </option>
              ))}
            </select>
          </ActionForm>
        </section>
      </div>
    </>
  );
}
