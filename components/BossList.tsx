'use client';

import Link from 'next/link';
import type { BossView } from '@/lib/dimensian/types';
import { fold, killCount, killText, pct } from '@/lib/dimensian/format';
import { useUrlState } from '@/lib/useUrlState';
import Search from './Search';
import Tabs from './Tabs';

export type BossRow = Pick<BossView, 'name' | 'slug' | 'image' | 'kills' | 'last'> & { today: number | null; dead: boolean };
type Filter = 'todos' | 'mortos' | 'nunca';

/** Todos os bosses da lista. Quem morreu por último vem primeiro. */
export default function BossList({ bosses }: { bosses: BossRow[] }) {
  const [q, setQ] = useUrlState<string>('q', ''), [filter, setFilter] = useUrlState<Filter>('filtro', 'todos', ['todos', 'mortos', 'nunca']);
  const n = { mortos: bosses.filter((b) => b.last).length, todos: bosses.length };
  const rows = bosses
    .filter((b) => filter === 'todos' || (filter === 'mortos') === !!b.last)
    .filter((b) => fold(b.name).includes(fold(q)))
    .sort((a, b) => (b.last?.days[1] ?? '').localeCompare(a.last?.days[1] ?? '') || (b.last?.days[0] ?? '').localeCompare(a.last?.days[0] ?? '') || a.name.localeCompare(b.name));

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Tabs label="Filtrar bosses" value={filter} onChange={setFilter}
          options={[['todos', `Todos (${n.todos})`], ['mortos', `Já morreram (${n.mortos})`], ['nunca', `Ainda não (${n.todos - n.mortos})`]]} />
        <Search value={q} onChange={setQ} />
      </div>
      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
        {rows.map((b) => (
          <li key={b.slug}>
            <Link href={`/boss/${b.slug}`} prefetch={false} className="grid grid-cols-[48px_minmax(0,1fr)_auto] items-center gap-4 px-4 py-2.5 hover:bg-surface-hover focus-visible:-outline-offset-2 md:grid-cols-[48px_minmax(0,1.4fr)_minmax(0,1fr)_110px]">
              <span className="flex h-12 w-12 items-center justify-center"><img src={b.image} alt="" loading="lazy" className="max-h-12 max-w-12 object-contain" /></span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-white">{b.name}</span>
                <span className="block text-xs text-secondary">{b.last ? `Última morte: ${killText(b.last)}` : 'Ainda não morreu'}</span>
              </span>
              <span className="hidden text-sm text-secondary tabular-nums md:block">{b.last && killCount(b.kills)}</span>
              <span className="text-right">
                {b.dead ? <span className="text-sm font-medium text-emerald-400">Morto hoje</span> : b.today === null ? <span className="text-xs text-secondary">Sem previsão</span> : <>
                  <span className="block text-sm font-semibold text-white tabular-nums">{pct(b.today)}</span>
                  <span className="block text-xs text-secondary">hoje</span>
                </>}
              </span>
            </Link>
          </li>
        ))}
        {!rows.length && <li className="px-4 py-10 text-center text-sm text-secondary">Nenhum boss encontrado.</li>}
      </ul>
    </>
  );
}
