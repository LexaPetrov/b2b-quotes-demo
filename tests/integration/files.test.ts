import { afterAll, beforeAll, expect, it } from 'vitest';
import type { Actor } from '@/lib/permissions';
import { db, warehouseDb } from '@/server/db';
import { ensureBucket, openAttachment, uploadAttachment } from '@/server/files';
import { createRequest, getRequest } from '@/server/requests';
import { createActor, resetApp } from './helpers';

let owner: Actor;
let requestId: string;

beforeAll(async () => {
  await resetApp();
  await ensureBucket();
  owner = await createActor('CLIENT');
  ({ id: requestId } = await createRequest(owner, { comment: '', items: [{ sku: 'GLV-NIT-M', quantity: 1 }] }));
});

afterAll(() => Promise.all([db.$disconnect(), warehouseDb.$disconnect()]));

it('файл сохраняется в S3 и открывается только своей компании', async () => {
  await uploadAttachment(owner, requestId, new File(['%PDF-1.7 договор'], 'Договор №1.pdf'));
  const [file] = (await getRequest(owner, requestId)).attachments;

  const { attachment, body } = await openAttachment(owner, file!.id);
  expect(attachment.filename).toBe('Договор №1.pdf');
  expect(await new Response(body).text()).toBe('%PDF-1.7 договор');

  const stranger = await createActor('CLIENT');
  await expect(openAttachment(stranger, file!.id)).rejects.toThrow('Файл не найден');
  await expect(uploadAttachment(stranger, requestId, new File(['%PDF-'], 'a.pdf'))).rejects.toThrow(
    'Заявка не найдена',
  );
});

it('неподходящие файлы не попадают в хранилище', async () => {
  await expect(uploadAttachment(owner, requestId, new File(['<script>'], 'a.pdf'))).rejects.toThrow(
    'Подходят только',
  );
  await expect(uploadAttachment(owner, requestId, new File([], 'a.pdf'))).rejects.toThrow('Выберите файл');
});
