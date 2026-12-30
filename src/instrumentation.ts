const INTERVAL_MS = 5_000;

/** Фоновый обработчик очереди. Копий приложения может быть несколько: задачи не пересекаются. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { processOutbox } = await import('./server/outbox');

  const tick = async () => {
    try {
      await processOutbox();
    } catch (error) {
      console.error('Очередь задач недоступна:', error);
    }
    setTimeout(tick, INTERVAL_MS).unref();
  };
  setTimeout(tick, INTERVAL_MS).unref();
}
