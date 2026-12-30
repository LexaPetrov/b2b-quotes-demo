import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ActionForm } from '@/components/action-form';
import { getActor } from '@/server/session';
import { signIn } from './actions';

export const metadata: Metadata = { title: 'Вход' };

export default async function LoginPage() {
  if (await getActor()) redirect('/requests');
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-4">
      <h1>Кабинет заявок</h1>
      <p className="mt-1 mb-6 text-slate-600">Войдите, чтобы работать с заявками и предложениями.</p>
      <ActionForm action={signIn} submit="Войти" className="card">
        <label className="label" htmlFor="email">
          Почта
        </label>
        <input id="email" name="email" type="email" autoComplete="username" required className="field mb-4" />
        <label className="label" htmlFor="password">
          Пароль
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className="field mb-5"
        />
      </ActionForm>
    </main>
  );
}
