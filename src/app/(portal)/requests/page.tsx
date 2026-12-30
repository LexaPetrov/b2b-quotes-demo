import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge } from '@/components/badge';
import { formatDateTime, requestStatus } from '@/lib/labels';
import { can } from '@/lib/permissions';
import { listRequests } from '@/server/requests';
import { requireActor } from '@/server/session';

export const metadata: Metadata = { title: 'Заявки' };

export default async function RequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string | string[]; before?: string | string[] }>;
}) {
  const actor = await requireActor();
  const params = await searchParams;
  const status = typeof params.status === 'string' ? params.status : undefined;
  const before = Number(params.before);
  const { items, nextBefore } = await listRequests(actor, {
    status,
    before: Number.isInteger(before) && before > 0 && before < 2 ** 31 ? before : undefined,
  });
  const isStaff = actor.role !== 'CLIENT';

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="mr-auto">Заявки</h1>
        <form className="flex gap-2">
          <select name="status" defaultValue={status ?? ''} aria-label="Статус" className="field">
            <option value="">Все статусы</option>
            {Object.entries(requestStatus).map(([value, { text }]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
          <button className="btn btn-secondary">Показать</button>
        </form>
        {can(actor, 'request:create') && (
          <Link href="/requests/new" className="btn">
            Новая заявка
          </Link>
        )}
      </div>

      {items.length === 0 ? (
        <p className="card text-slate-600">Заявок пока нет.</p>
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="table">
            <thead>
              <tr>
                <th>Номер</th>
                <th>Статус</th>
                {isStaff && <th>Компания</th>}
                <th>Позиций</th>
                <th>Менеджер</th>
                <th>Создана</th>
              </tr>
            </thead>
            <tbody>
              {items.map((request) => (
                <tr key={request.id}>
                  <td>
                    <Link href={`/requests/${request.id}`} className="link">
                      №{request.number}
                    </Link>
                  </td>
                  <td>
                    <Badge {...requestStatus[request.status]} />
                  </td>
                  {isStaff && <td>{request.company.name}</td>}
                  <td>{request._count.items}</td>
                  <td>{request.manager?.name ?? '—'}</td>
                  <td className="whitespace-nowrap">{formatDateTime(request.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {nextBefore && (
        <Link
          href={{ pathname: '/requests', query: { ...(status && { status }), before: nextBefore } }}
          className="btn btn-secondary mt-4"
        >
          Более ранние
        </Link>
      )}
    </>
  );
}
