import { NotFoundError } from '@/lib/errors';
import { openAttachment } from '@/server/files';
import { getActor } from '@/server/session';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await getActor();
  if (!actor) return new Response('Войдите в кабинет', { status: 401 });
  try {
    const { attachment, body } = await openAttachment(actor, (await params).id);
    return new Response(body, {
      headers: {
        'Content-Type': attachment.contentType,
        'Content-Length': String(attachment.size),
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(attachment.filename)}`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) {
    if (error instanceof NotFoundError) return new Response(error.message, { status: 404 });
    console.error('Не открылся файл:', error);
    return new Response('Хранилище недоступно', { status: 502 });
  }
}
