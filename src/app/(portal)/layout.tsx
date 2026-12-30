import Link from 'next/link';
import { roleName } from '@/lib/labels';
import { can } from '@/lib/permissions';
import { requireActor } from '@/server/session';
import { signOut } from '../login/actions';

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireActor();
  return (
    <>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <nav className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
            <Link href="/requests" className="link">
              Заявки
            </Link>
            <Link href="/shipments" className="link">
              Отгрузки
            </Link>
            {can(actor, 'user:manage') && (
              <Link href="/users" className="link">
                Пользователи
              </Link>
            )}
          </nav>
          <div className="ml-auto flex items-center gap-4 text-sm">
            <span>
              {actor.name} <span className="text-slate-500">· {roleName[actor.role]}</span>
            </span>
            <form action={signOut}>
              <button className="link cursor-pointer">Выйти</button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
    </>
  );
}
