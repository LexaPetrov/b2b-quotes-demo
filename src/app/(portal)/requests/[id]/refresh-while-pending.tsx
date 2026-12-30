'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/** Склад отвечает в фоне, поэтому обновляем страницу, пока резерв не готов. */
export function RefreshWhilePending() {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), 2_000);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}
