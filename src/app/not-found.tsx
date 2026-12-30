import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md px-4 py-24 text-center">
      <h1>Страница не найдена</h1>
      <p className="mt-2 text-slate-600">Её нет, или у вас нет к ней доступа.</p>
      <Link href="/requests" className="btn mt-6">
        К заявкам
      </Link>
    </main>
  );
}
