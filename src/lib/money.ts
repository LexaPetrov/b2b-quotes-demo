/** Деньги храним и считаем в копейках: у дробных чисел сумма не сходится. */
const MAX_CENTS = 1_000_000_000;

const formatter = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB' });

export const formatMoney = (cents: number) => formatter.format(cents / 100);

/** «1 234,5» → 123450. Возвращает null, если это не положительная сумма. */
export function parseMoney(input: string): number | null {
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(input.replace(/\s/g, ''));
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return cents > 0 && cents <= MAX_CENTS ? cents : null;
}

/** Обратное преобразование для значения в поле ввода. */
export const toMoneyInput = (cents: number) => (cents / 100).toFixed(2).replace('.', ',');

export const sumLines = (lines: { priceCents: number; quantity: number }[]) =>
  lines.reduce((total, line) => total + line.priceCents * line.quantity, 0);
