import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ActionForm } from '@/components/action-form';
import { Badge } from '@/components/badge';
import { NotFoundError } from '@/lib/errors';
import { formatDateTime, requestStatus, shipmentStatus } from '@/lib/labels';
import { formatMoney } from '@/lib/money';
import { can } from '@/lib/permissions';
import { getItemInsights, getRequest } from '@/server/requests';
import { requireActor } from '@/server/session';
import { cancelRequestAction, takeRequestAction, uploadAction } from '../actions';
import { ClientReply, QuoteHistory, SendQuote } from './quotes';
import { RefreshWhilePending } from './refresh-while-pending';

export const metadata: Metadata = { title: 'Заявка' };

export default async function RequestPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor();
  const request = await getRequest(actor, (await params).id).catch((error) => {
    if (error instanceof NotFoundError) notFound();
    throw error;
  });

  const staff = can(actor, 'stock:view') ? await getItemInsights(actor, request) : null;
  const latest = request.quotes[0];
  const isOpen = ['NEW', 'IN_REVIEW', 'QUOTED', 'NEGOTIATION'].includes(request.status);
  const canQuote =
    can(actor, 'quote:send') && (request.status === 'IN_REVIEW' || request.status === 'NEGOTIATION');

  return (
    <>
      <div className="mb-6 flex flex-wrap items-start gap-3">
        <div className="mr-auto">
          <h1 className="flex flex-wrap items-center gap-3">
            Заявка №{request.number} <Badge {...requestStatus[request.status]} />
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {request.company.name}, ИНН {request.company.taxId} · {request.createdBy.name} ·{' '}
            {formatDateTime(request.createdAt)}
          </p>
        </div>
        {can(actor, 'request:take') && request.status === 'NEW' && (
          <ActionForm action={takeRequestAction.bind(null, request.id)} submit="Взять в работу" />
        )}
        {can(actor, 'request:cancel') && isOpen && (
          <ActionForm
            action={cancelRequestAction.bind(null, request.id)}
            submit="Отменить заявку"
            variant="btn-danger"
          />
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <section className="card">
            <h2 className="mb-3">Товары</h2>
            {staff && staff.unavailable.length > 0 && (
              <p role="status" className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                Временно нет данных: {staff.unavailable.join(', ')}. С заявкой можно работать без них.
              </p>
            )}
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>Товар</th>
                    <th>Нужно</th>
                    {staff && (
                      <>
                        <th>Свободно на складе</th>
                        <th>В других заявках</th>
                        <th>Рынок за 30 дней</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {request.items.map((item) => {
                    const insight = staff?.insights.get(item.sku);
                    const noStock = staff?.unavailable.includes('склад');
                    const short = insight && !noStock && insight.available < item.quantity;
                    const contested =
                      insight && !noStock && !short && insight.available < item.quantity + insight.competing;
                    return (
                      <tr key={item.id}>
                        <td>
                          {item.name}
                          <div className="text-xs text-slate-500">{item.sku}</div>
                        </td>
                        <td className="whitespace-nowrap">
                          {item.quantity} {item.unit}
                        </td>
                        {insight && (
                          <>
                            <td>
                              {noStock ? '—' : insight.available}
                              {short && <div className="text-xs text-red-700">не хватает</div>}
                              {contested && <div className="text-xs text-amber-800">на всех не хватит</div>}
                            </td>
                            <td>{insight.competing || '—'}</td>
                            <td className="whitespace-nowrap">
                              {insight.market ? (
                                <>
                                  {formatMoney(insight.market.avgCents)}
                                  <div className="text-xs text-slate-500">
                                    {formatMoney(insight.market.minCents)} – {formatMoney(insight.market.maxCents)}
                                  </div>
                                </>
                              ) : (
                                '—'
                              )}
                            </td>
                          </>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {request.comment && (
              <p className="mt-4 text-sm whitespace-pre-line text-slate-700">
                <span className="font-medium">Комментарий:</span> {request.comment}
              </p>
            )}
          </section>

          {canQuote && <SendQuote request={request} insights={staff?.insights} />}
          {can(actor, 'quote:reply') && request.status === 'QUOTED' && latest?.status === 'SENT' && (
            <ClientReply request={request} quote={latest} />
          )}
          <QuoteHistory request={request} />
        </div>

        <aside className="min-w-0 space-y-6">
          {request.shipment && (
            <section className="card">
              <h2 className="mb-3">Отгрузка №{request.shipment.number}</h2>
              <Badge {...shipmentStatus[request.shipment.status]} />
              {request.shipment.status === 'PENDING' && <RefreshWhilePending />}
            </section>
          )}
          <section className="card">
            <h2 className="mb-3">Файлы</h2>
            {request.attachments.length > 0 && (
              <ul className="mb-4 space-y-2 text-sm">
                {request.attachments.map((file) => (
                  <li key={file.id}>
                    <a href={`/api/files/${file.id}`} className="link break-all">
                      {file.filename}
                    </a>
                    <div className="text-xs text-slate-500">
                      {Math.max(1, Math.round(file.size / 1024))} КБ · {file.uploadedBy.name}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <ActionForm
              action={uploadAction.bind(null, request.id)}
              submit="Загрузить"
              variant="btn-secondary"
            >
              <label className="label" htmlFor="file">
                PDF, PNG или JPEG до 10 МБ
              </label>
              <input
                id="file"
                name="file"
                type="file"
                required
                accept=".pdf,.png,.jpg,.jpeg"
                className="mb-3 w-full text-sm"
              />
            </ActionForm>
          </section>
          <section className="card">
            <h2 className="mb-3">История</h2>
            <ol className="space-y-3 text-sm">
              {request.events.map((event) => (
                <li key={event.id}>
                  {event.message}
                  <div className="text-xs text-slate-500">
                    {event.actor?.name ?? 'Система'} · {formatDateTime(event.createdAt)}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </aside>
      </div>
    </>
  );
}
