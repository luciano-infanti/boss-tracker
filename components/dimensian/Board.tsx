'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { BossView } from '@/lib/dimensian/types';
import { killText, pct, windowText } from '@/lib/dimensian/format';
import Confidence from './Confidence';

const TABS = [
  ['previsao', 'Com previsão'],
  ['sem', 'Só registro'],
  ['todos', 'Todos'],
] as const;

export default function Board({ bosses, today }: { bosses: BossView[]; today: string }) {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('previsao');
  const [q, setQ] = useState('');
  const rows = useMemo(() => bosses
    .filter((b) => (q || tab === 'todos' ? true : tab === 'previsao' ? b.forecast : !b.forecast))
    .filter((b) => b.name.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => (b.forecast?.today ?? -1) - (a.forecast?.today ?? -1) || (b.forecast?.next3 ?? 0) - (a.forecast?.next3 ?? 0) || (a.since ?? 1e9) - (b.since ?? 1e9) || a.name.localeCompare(b.name)), [bosses, tab, q]);

  return (
    <section>
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="flex rounded-lg border border-border bg-surface/80 p-1" role="group" aria-label="Filtrar bosses">
          {TABS.map(([id, label]) => (
            <button key={id} onClick={() => setTab(id)} aria-pressed={tab === id}
              className={`px-3 py-1.5 rounded-md text-[13px] font-medium transition-colors ${tab === id ? 'bg-purple-500/20 text-white' : 'text-secondary hover:text-white'}`}>
              {label}
            </button>
          ))}
        </div>
        <label className="relative flex-1 min-w-[180px] max-w-xs">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-secondary" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar boss" aria-label="Buscar boss"
            className="w-full rounded-lg border border-border bg-surface/80 py-2 pl-9 pr-3 text-sm text-white placeholder:text-secondary focus:outline-none focus:border-purple-500" />
        </label>
      </div>

      <ul className="rounded-xl border border-border bg-surface/80 divide-y divide-border overflow-hidden">
        {rows.map((b) => {
          const dead = b.last?.days[0] === today && b.last.days[1] === today;
          return (
            <li key={b.slug}>
              <Link href={`/dimensian/${b.slug}`} className="grid grid-cols-[48px_1fr_auto] md:grid-cols-[48px_minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_150px] items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-surface-hover/70 transition-colors">
                <span className="flex h-12 w-12 items-center justify-center">
                  <img src={b.image} alt="" loading="lazy" className="max-h-12 max-w-12 object-contain" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-white">{b.name}</span>
                  <span className="block truncate text-xs text-secondary">
                    {b.last ? `Última morte: ${killText(b.last)}` : 'Ainda não morreu no Dimensian'}
                  </span>
                </span>
                <span className="hidden md:block text-xs text-secondary">
                  {b.forecast && <>Mais provável<br /><span className="text-sm text-white tabular-nums">{windowText(b.forecast.p50)}</span></>}
                </span>
                <span className="hidden md:block">
                  {b.forecast ? <Confidence level={b.forecast.level} /> : <span className="text-xs text-secondary">{b.why === 'mecanica' ? 'Depende de mecânica' : 'Sem histórico para prever'}</span>}
                </span>
                <span className="text-right">
                  {dead ? <span className="text-sm font-medium text-emerald-400">Morto hoje</span> : b.forecast && (
                    <>
                      <span className="block text-lg font-semibold text-white tabular-nums leading-tight">{pct(b.forecast.today)}</span>
                      <span className="block text-xs text-secondary tabular-nums">3 dias: {pct(b.forecast.next3)}</span>
                    </>
                  )}
                </span>
              </Link>
            </li>
          );
        })}
        {!rows.length && <li className="px-4 py-10 text-center text-sm text-secondary">Nenhum boss com esse nome.</li>}
      </ul>
    </section>
  );
}
