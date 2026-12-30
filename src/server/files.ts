import { randomUUID } from 'node:crypto';
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { env } from '@/lib/env';
import { AppError, NotFoundError } from '@/lib/errors';
import { type Actor, companyScope } from '@/lib/permissions';
import { db } from './db';

export const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_FILES = 20;

/** Тип определяем по первым байтам: расширение и заголовок браузера легко подделать. */
const signatures: { type: string; extensions: string[]; bytes: number[] }[] = [
  { type: 'application/pdf', extensions: ['pdf'], bytes: [0x25, 0x50, 0x44, 0x46, 0x2d] },
  { type: 'image/png', extensions: ['png'], bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { type: 'image/jpeg', extensions: ['jpg', 'jpeg'], bytes: [0xff, 0xd8, 0xff] },
];

export function detectFileType(filename: string, content: Uint8Array): string | null {
  const extension = filename.split('.').pop()?.toLowerCase() ?? '';
  const match = signatures.find(({ bytes }) => bytes.every((byte, i) => content[i] === byte));
  return match?.extensions.includes(extension) ? match.type : null;
}

let client: S3Client | undefined;
const s3 = () =>
  (client ??= new S3Client({
    endpoint: env().S3_ENDPOINT,
    region: env().S3_REGION,
    forcePathStyle: true,
    credentials: { accessKeyId: env().S3_ACCESS_KEY_ID, secretAccessKey: env().S3_SECRET_ACCESS_KEY },
  }));

export async function ensureBucket() {
  const Bucket = env().S3_BUCKET;
  try {
    await s3().send(new HeadBucketCommand({ Bucket }));
  } catch {
    await s3().send(new CreateBucketCommand({ Bucket }));
  }
}

export async function uploadAttachment(actor: Actor, requestId: string, file: File) {
  const request = await db.request.findFirst({
    where: { id: requestId, ...companyScope(actor) },
    select: { id: true, _count: { select: { attachments: true } } },
  });
  if (!request) throw new NotFoundError('Заявка не найдена');
  if (request._count.attachments >= MAX_FILES) throw new AppError(`Не больше ${MAX_FILES} файлов на заявку`);
  if (file.size === 0) throw new AppError('Выберите файл');
  if (file.size > MAX_FILE_SIZE) throw new AppError('Файл больше 10 МБ');

  const body = new Uint8Array(await file.arrayBuffer());
  const filename = file.name.slice(-200);
  const contentType = detectFileType(filename, body);
  if (!contentType) throw new AppError('Подходят только PDF, PNG и JPEG');

  // Имя файла не попадает в ключ: в нём могут быть любые символы
  const key = `requests/${requestId}/${randomUUID()}`;
  const Bucket = env().S3_BUCKET;
  await s3().send(new PutObjectCommand({ Bucket, Key: key, Body: body, ContentType: contentType }));
  try {
    await db.request.update({
      where: { id: requestId },
      data: {
        attachments: { create: { key, filename, contentType, size: file.size, uploadedById: actor.id } },
        events: { create: { actorId: actor.id, message: `Добавлен файл «${filename}»` } },
      },
    });
  } catch (error) {
    // Запись в базе не появилась: не оставляем в хранилище файл, о котором никто не знает
    await s3().send(new DeleteObjectCommand({ Bucket, Key: key })).catch(console.error);
    throw error;
  }
}

export async function openAttachment(actor: Actor, id: string) {
  const attachment = await db.attachment.findFirst({ where: { id, request: companyScope(actor) } });
  if (!attachment) throw new NotFoundError('Файл не найден');
  const object = await s3().send(new GetObjectCommand({ Bucket: env().S3_BUCKET, Key: attachment.key }));
  if (!object.Body) throw new NotFoundError('Файл не найден');
  return { attachment, body: object.Body.transformToWebStream() };
}
