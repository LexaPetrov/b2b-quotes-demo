import { type Browser, expect, test } from '@playwright/test';

async function signIn(browser: Browser, email: string) {
  const page = await (await browser.newContext()).newPage();
  await page.goto('/login');
  await page.getByLabel('Почта').fill(email);
  await page.getByLabel('Пароль').fill('demo-password');
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page.getByRole('heading', { name: 'Заявки' })).toBeVisible();
  return page;
}

test('клиент и менеджер проходят путь от заявки до резерва', async ({ browser }) => {
  const client = await signIn(browser, 'north@demo.local');
  await client.getByRole('link', { name: 'Новая заявка' }).click();
  await client.getByLabel('Товар 1', { exact: true }).selectOption('MSK-3L-50');
  await client.getByLabel('Количество').fill('2');
  await client.getByRole('button', { name: 'Отправить заявку' }).click();
  await expect(client.getByRole('heading', { name: /Заявка №\d+/ })).toBeVisible();
  // Клиенту не показываем внутренние данные
  await expect(client.getByText('Свободно на складе')).toHaveCount(0);

  await client.getByLabel('PDF, PNG или JPEG до 10 МБ').setInputFiles({
    name: 'Договор.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.7 demo'),
  });
  await client.getByRole('button', { name: 'Загрузить' }).click();
  await expect(client.getByRole('link', { name: 'Договор.pdf' })).toBeVisible();

  const manager = await signIn(browser, 'manager@demo.local');
  await manager.goto(client.url());
  await expect(manager.getByText('Свободно на складе')).toBeVisible();
  await manager.getByRole('button', { name: 'Взять в работу' }).click();
  // Ошибка не должна стирать то, что менеджер уже ввёл
  await manager.getByLabel(/Маски/).fill('сто');
  await manager.getByLabel('Комментарий').fill('Доставка включена');
  await manager.getByRole('button', { name: 'Отправить предложение' }).click();
  await expect(manager.getByText('Проверьте цену «сто»')).toBeVisible();
  await expect(manager.getByLabel('Комментарий')).toHaveValue('Доставка включена');
  await manager.getByLabel(/Маски/).fill('190');
  await manager.getByRole('button', { name: 'Отправить предложение' }).click();
  await expect(manager.getByText('Есть предложение')).toBeVisible();

  await client.reload();
  await client.getByText('Предложить свою цену').click();
  await client.getByLabel(/Маски/).fill('180,50');
  await client.getByRole('button', { name: 'Отправить свою цену' }).click();
  await expect(client.getByText('Торг', { exact: true })).toBeVisible();

  await manager.reload();
  await expect(manager.getByLabel(/Маски/)).toHaveValue('180,50');
  await manager.getByRole('button', { name: 'Отправить предложение' }).click();
  await expect(manager.getByText('Есть предложение')).toBeVisible();

  await client.reload();
  await client.getByRole('button', { name: 'Принять' }).click();
  await expect(client.getByText('Товар в резерве')).toBeVisible({ timeout: 20_000 });

  // Другая компания не откроет ни заявку, ни файл
  const stranger = await signIn(browser, 'east@demo.local');
  await stranger.goto(client.url());
  await expect(stranger.getByRole('heading', { name: 'Страница не найдена' })).toBeVisible();
  const file = await client.getByRole('link', { name: 'Договор.pdf' }).getAttribute('href');
  expect((await stranger.request.get(file!)).status()).toBe(404);
  expect((await client.request.get(file!)).status()).toBe(200);
});
