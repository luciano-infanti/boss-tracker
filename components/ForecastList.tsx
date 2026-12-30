'use client';

import Link from 'next/link';
import type { BossView, Forecast } from '@/lib/dimensian/types';
import { addDays, br, dataText, fold, killText, pct, windowText } from '@/lib/dimensian/format';
import { useUrlState } from '@/lib/useUrlState';
import Confidence from './Confidence';
import Search from './Search';
import Tabs from './Tabs';

export type ForecastRow = Pick<BossView, 'name' | 'slug' | 'image' | 'last' | 'raid'> & { forecast: Forecast; dead: boolean };
const DAYS = 14;
const ORDER = { baixa: 0, media: 1, alta: 2 };

/** Chance de a próxima morte cair em cada um dos próximos 14 dias. Quanto mais claro, maior a chance. */
function Strip({ today, forecast: f }: { today: string; forecast: Forecast }) {
  const skip = f.start > today ? 1 : 0; // morto hoje: a previsão começa amanhã
  const cells = Array.from({ length: DAYS }, (_, i) => (i < skip ? 0 : f.curve[i - skip] ?? 0));
  return (
    <span className="flex gap-0.5" role="img" aria-label={`Chance por dia, de ${br(today)} a ${br(addDays(today, DAYS - 1))}: ${cells.map(pct).join(', ')}`}>
      {cells.map((p, i) => (
        <span key={i} title={`${br(addDays(today, i))}: ${pct(p)}`} className="h-6 flex-1 rounded-sm bg-white/5">
          <span className="block h-full rounded-sm bg-purple-400" style={{ opacity: Math.min(1, p / 0.25) }} />
        </span>
      ))}
    </span>
  );
}

export default function ForecastList({ bosses, today }: { bosses: ForecastRow[]; today: string }) {
  const [q, setQ] = useUrlState<string>('q', ''), [sort, setSort] = useUrlState<'today' | 'next3' | 'level'>('ordem', 'today', ['today', 'next3', 'level']);
  const rows = bosses.filter((b) => fold(b.name).includes(fold(q))).sort((a, b) => {
    const x = a.forecast, y = b.forecast;
    return (sort === 'level' ? ORDER[y.level] - ORDER[x.level] || (y.skill ?? 0) - (x.skill ?? 0) : sort === 'next3' ? y.next3 - x.next3 : 0)
      || Number(a.dead) - Number(b.dead) || y.today - x.today || y.next3 - x.next3 || a.name.localeCompare(b.name);
  });
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Tabs label="Ordenar previsões" value={sort} onChange={setSort} options={[['today', 'Até o save'], ['next3', '3 dias'], ['level', 'Confiança']]} />
        <Search value={q} onChange={setQ} />
      </div>
      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
        {rows.map((b) => (
          <li key={b.slug}>
            <Link href={`/boss/${b.slug}`} prefetch={false} className="grid grid-cols-[48px_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-3 hover:bg-surface-hover focus-visible:-outline-offset-2 md:grid-cols-[48px_minmax(0,1fr)_minmax(0,1.3fr)_90px]">
              <span className="flex h-12 w-12 items-center justify-center"><img src={b.image} alt="" loading="lazy" className="max-h-12 max-w-12 object-contain" /></span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-white">{b.name}</span>
                <span className="block text-xs text-secondary">{b.last ? `Última morte: ${killText(b.last)}` : 'Ainda não morreu'}</span>
                <Confidence level={b.forecast.level} />
                <span className="block text-xs text-secondary">{dataText(b.forecast)}</span>
                {b.raid && <span className="block text-xs text-secondary">Mesma raid: {bosses.filter((x) => x.raid === b.raid && x.slug !== b.slug).map((x) => x.name).join(', ')}</span>}
              </span>
              <span className="order-last col-span-3 md:order-none md:col-span-1">
                <Strip today={today} forecast={b.forecast} />
                <span className="mt-1 block text-xs text-secondary">Mais provável: <span className="text-white tabular-nums">{windowText(b.forecast.p50)}</span></span>
              </span>
              <span className="text-right">
                {b.dead ? <span className="text-sm font-medium text-emerald-400">Já morreu</span> : <span className="block text-lg font-semibold leading-tight text-white tabular-nums">{pct(b.forecast.today)}</span>}
                <span className="block text-xs text-secondary tabular-nums">3 dias: {pct(b.forecast.next3)}</span>
              </span>
            </Link>
          </li>
        ))}
        {!rows.length && <li className="px-4 py-10 text-center text-sm text-secondary">Nenhum boss encontrado.</li>}
      </ul>
    </>
  );
}
