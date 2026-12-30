import { describe, expect, it } from 'vitest';
import { parseMoney, sumLines, toMoneyInput } from '@/lib/money';

describe('parseMoney', () => {
  it.each([
    ['1234', 123_400],
    ['1 234,5', 123_450],
    ['1\u00a0234.05', 123_405],
    ['0,01', 1],
  ])('понимает «%s»', (input, cents) => {
    expect(parseMoney(input)).toBe(cents);
  });

  it.each(['', '0', '-5', '1,234', '1e3', 'abc', '99999999999'])('отклоняет «%s»', (input) => {
    expect(parseMoney(input)).toBeNull();
  });

  it('возвращает то же число после показа в поле', () => {
    expect(parseMoney(toMoneyInput(123_405))).toBe(123_405);
  });
});

it('складывает копейки без ошибок округления', () => {
  expect(sumLines([{ priceCents: 10, quantity: 1 }, { priceCents: 20, quantity: 1 }])).toBe(30);
  expect(sumLines([{ priceCents: 62_015, quantity: 300 }])).toBe(18_604_500);
});
