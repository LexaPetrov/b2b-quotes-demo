import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Кабинет заявок', template: '%s · Кабинет заявок' },
  description: 'Заявки, коммерческие предложения и отгрузки в одном кабинете',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
