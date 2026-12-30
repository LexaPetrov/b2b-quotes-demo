import type { Metadata } from 'next';
import { requireActor } from '@/server/session';
import { getCatalog } from '@/server/warehouse';
import { RequestForm } from './request-form';

export const metadata: Metadata = { title: 'Новая заявка' };

export default async function NewRequestPage() {
  await requireActor('request:create');
  return (
    <>
      <h1 className="mb-6">Новая заявка</h1>
      <RequestForm products={await getCatalog()} />
    </>
  );
}
