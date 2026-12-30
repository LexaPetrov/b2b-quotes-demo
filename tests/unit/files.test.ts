import { expect, it } from 'vitest';
import { detectFileType } from '@/server/files';

const pdf = new TextEncoder().encode('%PDF-1.7');

it('определяет тип по содержимому', () => {
  expect(detectFileType('contract.PDF', pdf)).toBe('application/pdf');
  expect(detectFileType('photo.jpeg', new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
});

it('отклоняет подмену: расширение и содержимое не совпадают', () => {
  expect(detectFileType('page.pdf', new TextEncoder().encode('<script>'))).toBeNull();
  expect(detectFileType('image.png', pdf)).toBeNull();
  expect(detectFileType('contract', pdf)).toBeNull();
});
