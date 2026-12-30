import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionForm } from '@/components/action-form';
import { Badge } from '@/components/badge';
import { formatDateTime, shipmentStatus } from '@/lib/labels';
import { can } from '@/lib/permissions';
import { requireActor } from '@/server/session';
import { listShipments, nextShipmentStatus } from '@/server/shipments';
import { advanceShipmentAction } from '../requests/actions';

export const metadata: Metadata = { title: 'Отгрузки' };

export default async function ShipmentsPage() {
  const actor = await requireActor();
  const shipments = await listShipments(actor);
  const canManage = can(actor, 'shipment:manage');

  return (
    <>
      <h1 className="mb-6">Отгрузки</h1>
      {shipments.length === 0 ? (
        <p className="card text-slate-600">Отгрузок пока нет. Они появляются, когда клиент принимает предложение.</p>
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="table">
            <thead>
              <tr>
                <th>Отгрузка</th>
                <th>Заявка</th>
                <th>Компания</th>
                <th>Статус</th>
                <th>Обновлена</th>
                {canManage && <th>Действие</th>}
              </tr>
            </thead>
            <tbody>
              {shipments.map((shipment) => {
                const next = nextShipmentStatus[shipment.status];
                return (
                  <tr key={shipment.id}>
                    <td>№{shipment.number}</td>
                    <td>
                      <Link href={`/requests/${shipment.request.id}`} className="link">
                        №{shipment.request.number}
                      </Link>
                    </td>
                    <td>{shipment.request.company.name}</td>
                    <td>
                      <Badge {...shipmentStatus[shipment.status]} />
                    </td>
                    <td className="whitespace-nowrap">{formatDateTime(shipment.updatedAt)}</td>
                    {canManage && (
                      <td>
                        {next ? (
                          <ActionForm
                            key={shipment.status}
                            action={advanceShipmentAction.bind(null, shipment.id, shipment.status)}
                            submit={next.action}
                            variant="btn-secondary"
                          />
                        ) : (
                          '—'
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
