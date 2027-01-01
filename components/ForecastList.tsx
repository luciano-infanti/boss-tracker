'use client';

import Link from 'next/link';
import type { BossView, Forecast } from '@/lib/dimensian/types';
import { LEVEL, addDays, br, fold, pct } from '@/lib/dimensian/format';
import { useUrlState } from '@/lib/useUrlState';
import Search from './Search';

export type ForecastRow = Pick<BossView, 'name' | 'slug' | 'image'> & { forecast: Forecast; dead: boolean };
type Sort = 'today' | 'next3' | 'level';
const DAYS = 14;
const ORDER = { baixa: 0, media: 1, alta: 2 };
const GRID = 'grid grid-cols-[40px_minmax(0,1fr)_68px_48px] items-center gap-x-4 md:grid-cols-[40px_minmax(0,1fr)_280px_72px_48px]';

/** Chance de a próxima morte cair em cada um dos próximos 14 dias. Quanto mais forte a cor, maior a chance. */
function Strip({ today, forecast: f }: { today: string; forecast: Forecast }) {
  const skip = f.start > today ? 1 : 0; // morto hoje: a previsão começa amanhã
  const cells = Array.from({ length: DAYS }, (_, i) => (i < skip ? 0 : f.curve[i - skip] ?? 0));
  return (
    <span className="order-last col-span-4 mt-2 flex gap-0.5 md:order-none md:col-span-1 md:mt-0" role="img" aria-label={`Chance por dia, de ${br(today)} a ${br(addDays(today, DAYS - 1))}: ${cells.map(pct).join(', ')}`}>
      {cells.map((p, i) => (
        <span key={i} title={`${br(addDays(today, i))}: ${pct(p)}`} className="h-3 flex-1 bg-raised md:h-5">
          <span className="block h-full bg-accent" style={{ opacity: Math.min(1, p / 0.25) }} />
        </span>
      ))}
    </span>
  );
}

export default function ForecastList({ bosses, today }: { bosses: ForecastRow[]; today: string }) {
  const [q, setQ] = useUrlState<string>('q', ''), [sort, setSort] = useUrlState<Sort>('ordem', 'today', ['today', 'next3', 'level']);
  const rows = bosses.filter((b) => fold(b.name).includes(fold(q))).sort((a, b) => {
    const x = a.forecast, y = b.forecast;
    return (sort === 'level' ? ORDER[y.level] - ORDER[x.level] || (y.skill ?? 0) - (x.skill ?? 0) : sort === 'next3' ? y.next3 - x.next3 : 0)
      || Number(a.dead) - Number(b.dead) || y.today - x.today || y.next3 - x.next3 || a.name.localeCompare(b.name);
  });
  const by = (id: Sort, text: string, cls: string) => (
    <button type="button" onClick={() => setSort(id)} aria-pressed={sort === id} className={`h-9 whitespace-nowrap ${cls} ${sort === id ? 'text-primary' : 'text-secondary hover:text-primary'}`}>
      {text}<span aria-hidden>{sort === id && ' ↓'}</span>
    </button>
  );
  return (
    <section>
      <Search value={q} onChange={setQ} />
      <div role="group" aria-label="Ordenar previsões" className={`${GRID} mt-2 border-b border-border text-xs`}>
        {by('level', 'Confiança', 'col-span-2 text-left')}
        <span className="hidden justify-between text-secondary tabular-nums md:flex"><span>{br(today)}</span><span>{br(addDays(today, DAYS - 1))}</span></span>
        {by('today', 'Até o save', 'text-right')}
        {by('next3', '3 dias', 'text-right')}
      </div>
      <ul className="divide-y divide-border">
        {rows.map((b) => (
          <li key={b.slug}>
            <Link href={`/boss/${b.slug}`} prefetch={false} className={`${GRID} py-2 text-sm hover:bg-raised focus-visible:-outline-offset-2`}>
              <img src={b.image} alt="" loading="lazy" className="h-10 w-10 object-contain" />
              <span className="min-w-0">
                <span className="block truncate font-medium">{b.name}</span>
                <span className="block text-xs text-secondary">Confiança {LEVEL[b.forecast.level].label}</span>
              </span>
              <Strip today={today} forecast={b.forecast} />
              <span className="whitespace-nowrap text-right tabular-nums">{b.dead ? <span className="text-secondary">Já morreu</span> : pct(b.forecast.today)}</span>
              <span className="text-right text-secondary tabular-nums">{pct(b.forecast.next3)}</span>
            </Link>
          </li>
        ))}
        {!rows.length && <li className="py-10 text-center text-sm text-secondary">Nenhum boss encontrado</li>}
      </ul>
    </section>
  );
}
