import { auth } from '@/server/auth';

/**
 * Вход и выход идут через серверные действия, где есть лимит попыток.
 * Наружу открыта только проверка сессии, чтобы лимит нельзя было обойти.
 */
export function GET(request: Request) {
  const isSession = new URL(request.url).pathname === '/api/auth/get-session';
  return isSession ? auth().handler(request) : new Response(null, { status: 404 });
}
