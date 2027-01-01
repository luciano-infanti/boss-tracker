'use client';

import Link from 'next/link';
import type { BossView } from '@/lib/dimensian/types';
import { fold, killCount, killText, never, pct } from '@/lib/dimensian/format';
import { useUrlState } from '@/lib/useUrlState';
import Search from './Search';

export type BossRow = Pick<BossView, 'name' | 'slug' | 'image' | 'kills' | 'last' | 'why'> & { today: number | null; dead: boolean };
type Filter = 'todos' | 'mortos' | 'nunca' | 'raros';
const FILTERS = [['todos', 'Todos'], ['mortos', 'Já morreram'], ['nunca', 'Ainda não'], ['raros', 'Nunca vistos']] as const;
const groupOf = (b: BossRow): Filter => (b.last ? 'mortos' : b.why === 'nunca-visto' ? 'raros' : 'nunca');
const GRID = 'grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-x-4 md:grid-cols-[40px_minmax(0,1fr)_176px_72px_96px]';

/** Todos os bosses da lista. Quem morreu por último vem primeiro; quem nunca foi visto no RubinOT fica no fim. */
export default function BossList({ bosses }: { bosses: BossRow[] }) {
  const [q, setQ] = useUrlState<string>('q', ''), [filter, setFilter] = useUrlState<Filter>('filtro', 'todos', ['todos', 'mortos', 'nunca', 'raros']);
  const rows = bosses
    .filter((b) => filter === 'todos' || filter === groupOf(b))
    .filter((b) => fold(b.name).includes(fold(q)))
    .sort((a, b) => (b.last?.days[1] ?? '').localeCompare(a.last?.days[1] ?? '') || (b.last?.days[0] ?? '').localeCompare(a.last?.days[0] ?? '') || Number(groupOf(a) === 'raros') - Number(groupOf(b) === 'raros') || a.name.localeCompare(b.name));

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex flex-wrap gap-x-4" role="group" aria-label="Filtrar bosses">
          {FILTERS.map(([id, text]) => (
            <button key={id} type="button" onClick={() => setFilter(id)} aria-pressed={filter === id} className={`h-9 text-sm ${filter === id ? '' : 'text-secondary hover:text-primary'}`}>{text}</button>
          ))}
        </div>
        <Search value={q} onChange={setQ} />
      </div>
      <div className={`${GRID} border-b border-border pb-2 text-xs text-secondary`}>
        <span className="col-span-2">Boss<span className="md:hidden"> e última morte</span></span>
        <span className="hidden md:block">Última morte</span>
        <span className="hidden text-right md:block">Mortes</span>
        <span className="text-right">Até o save</span>
      </div>
      <ul className="divide-y divide-border">
        {rows.map((b) => (
          <li key={b.slug}>
            <Link href={`/boss/${b.slug}`} prefetch={false} className={`${GRID} h-14 text-sm hover:bg-raised focus-visible:-outline-offset-2`}>
              <img src={b.image} alt="" loading="lazy" className="row-span-2 h-10 w-10 object-contain md:row-span-1" />
              <span className="truncate self-end font-medium md:self-auto">{b.name}</span>
              <span className="col-start-2 row-start-2 self-start text-xs text-secondary tabular-nums md:col-auto md:row-auto md:self-auto md:text-sm">{b.last ? killText(b.last) : never(b)}</span>
              <span className="hidden text-right text-secondary tabular-nums md:block">{b.last && killCount(b.kills)}</span>
              <span className="col-start-3 row-span-2 row-start-1 text-right tabular-nums md:col-auto md:row-auto">
                {b.dead ? <span className="text-secondary">Já morreu</span> : b.today === null ? <span className="text-secondary"><span aria-hidden>–</span><span className="sr-only">Sem previsão</span></span> : pct(b.today)}
              </span>
            </Link>
          </li>
        ))}
        {!rows.length && <li className="py-10 text-center text-sm text-secondary">Nenhum boss encontrado</li>}
      </ul>
    </>
  );
}
