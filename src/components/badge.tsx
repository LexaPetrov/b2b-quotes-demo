import type { Tone } from '@/lib/labels';

const tones: Record<Tone, string> = {
  gray: 'bg-slate-100 text-slate-700',
  blue: 'bg-sky-100 text-sky-800',
  amber: 'bg-amber-100 text-amber-900',
  green: 'bg-emerald-100 text-emerald-800',
  red: 'bg-red-100 text-red-800',
};

export const Badge = ({ text, tone }: { text: string; tone: Tone }) => (
  <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${tones[tone]}`}>
    {text}
  </span>
);
