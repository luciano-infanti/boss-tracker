import type { Metadata } from 'next';
import Link from 'next/link';
import { AlertTriangle } from 'lucide-react';
import Board from '@/components/dimensian/Board';
import { loadDimensian } from '@/lib/dimensian/load';
import { br, killText, pct, when } from '@/lib/dimensian/format';
import type { DayStatus, Kill } from '@/lib/dimensian/types';

export const revalidate = 900;
export const metadata: Metadata = { title: 'Dimensian | RubinOT Boss Tracker', description: 'Mortes e previsões de bosses raros no Dimensian' };

const DAY: Record<DayStatus, [string, string]> = {
  lido: ['bg-emerald-500', 'lido'],
  recuperado: ['bg-emerald-500/40', 'recuperado depois, com dia exato'],
  estimado: ['bg-amber-400', 'recuperado depois, com dia aproximado'],
  'sem-dados': ['bg-rose-500', 'sem dados'],
  'sem-leitura': ['bg-white/15', 'esperando leitura'],
  aberto: ['bg-white/15', 'em andamento'],
};

function byDate(found: (Kill & { name: string })[]) {
  const groups = new Map<string, (Kill & { name: string })[]>();
  for (const f of [...found].sort((a, b) => a.days[1].localeCompare(b.days[1]) || a.days[0].localeCompare(b.days[0]))) {
    groups.set(killText(f), [...(groups.get(killText(f)) ?? []), f]);
  }
  return [...groups];
}

export default async function DimensianPage() {
  const s = await loadDimensian();
  const stale = !s.lastReading || s.now - s.lastReading > 26 * 3600_000;
  const closed = s.coverage.filter((c) => !['aberto', 'sem-leitura'].includes(c.status)).at(-1)?.day;
  const dead = closed ? s.bosses.filter((b) => b.kills.some((k) => k.days[0] === closed && k.days[1] === closed)) : [];
  const maybe = closed ? s.bosses.filter((b) => !dead.includes(b) && b.kills.some((k) => k.days[0] <= closed && k.days[1] >= closed)) : [];
  const gap = s.gaps.at(-1);
  const recentGap = gap && s.now - gap.to < 3 * 86400_000 ? gap : null;
  const days = s.coverage.slice(-30);

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-2xl font-bold text-white">Dimensian</h1>
        <p className="mt-1 text-sm text-secondary">
          Dia de jogo {br(s.today)}, até o server save das 10h. {s.lastReading ? `Última leitura em ${when(s.lastReading)}.` : 'Nenhuma leitura ainda.'}
        </p>
      </header>

      {stale && (
        <p role="alert" className="flex gap-3 rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-sm text-white">
          <AlertTriangle size={18} className="shrink-0 text-amber-400" aria-hidden />
          A coleta não roda há mais de um dia. As chances abaixo já consideram que algum boss pode ter morrido nesse tempo. A próxima leitura recupera o que faltou, se vier em até 7 dias.
        </p>
      )}
      {recentGap && (
        <div className="rounded-xl border border-border bg-surface/80 px-4 py-3 text-sm">
          <p className="text-white">
            A coleta ficou {recentGap.missed} {recentGap.missed === 1 ? 'dia' : 'dias'} parada, de {when(recentGap.from)} a {when(recentGap.to)}.
            {recentGap.lost && ' Passou de 7 dias, então parte desse período ficou sem dados.'}
          </p>
          {recentGap.found.length ? (
            <dl className="mt-2 space-y-2">
              {byDate(recentGap.found).map(([date, found]) => (
                <div key={date} className="md:flex md:gap-3">
                  <dt className="shrink-0 text-white first-letter:uppercase md:w-44">{date}</dt>
                  <dd className="text-secondary">{found.map((f) => f.name).join(', ')}</dd>
                </div>
              ))}
            </dl>
          ) : <p className="mt-1 text-secondary">Nenhum boss da lista morreu nesse tempo.</p>}
        </div>
      )}

      {closed && (
        <section>
          <h2 className="mb-3 text-base font-semibold text-white">Mortos no dia de jogo {br(closed)}</h2>
          {dead.length ? (
            <ul className="flex flex-wrap gap-2">
              {dead.map((b) => (
                <li key={b.slug}>
                  <Link href={`/dimensian/${b.slug}`} className="flex items-center gap-2 rounded-lg border border-border bg-surface/80 py-1.5 pl-2 pr-3 text-sm text-white hover:bg-surface-hover">
                    <img src={b.image} alt="" className="h-8 w-8 object-contain" />
                    {b.name}
                  </Link>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-secondary">{maybe.length ? 'Nenhuma morte confirmada nesse dia.' : 'Nenhum boss da lista morreu nesse dia.'}</p>}
          {!!maybe.length && <p className="mt-3 text-sm text-secondary">Também podem ter morrido nesse dia, sem data exata: {maybe.map((b) => b.name).join(', ')}.</p>}
        </section>
      )}

      <div>
        <h2 className="mb-3 text-base font-semibold text-white">Chance de morrer até o próximo server save</h2>
        <Board bosses={s.bosses} today={s.today} />
      </div>

      <section className="grid gap-6 md:grid-cols-2">
        <div>
          <h2 className="mb-3 text-base font-semibold text-white">Coleta nos últimos {days.length} dias</h2>
          <ol className="flex flex-wrap gap-1">
            {days.map((d) => <li key={d.day} title={`${br(d.day)}: ${DAY[d.status][1]}`} aria-label={`${br(d.day)}: ${DAY[d.status][1]}`} className={`h-5 w-5 rounded ${DAY[d.status][0]}`} />)}
          </ol>
          <ul className="mt-3 space-y-1 text-xs text-secondary">
            {([...new Set(days.map((d) => d.status))] as DayStatus[]).map((k) => (
              <li key={k} className="flex items-center gap-2"><span className={`h-2.5 w-2.5 rounded-sm ${DAY[k][0]}`} />{DAY[k][1]}: {days.filter((d) => d.status === k).length}</li>
            ))}
          </ul>
          {!!s.divergences.length && <p className="mt-3 text-xs text-secondary">Números do site que não fecharam: {s.divergences.slice(-3).map((d) => `${d.name} em ${when(d.t)}`).join('; ')}.</p>}
        </div>
        <div>
          <h2 className="mb-3 text-base font-semibold text-white">Acerto das previsões</h2>
          {s.score.kills >= 20 ? (
            <p className="text-sm text-secondary">Os 10 bosses mais prováveis de cada dia incluíram <span className="font-semibold text-white">{pct(s.score.top10Rate ?? 0)}</span> das {s.score.kills} mortes, em {s.score.days} dias. A previsão é gravada antes do resultado.</p>
          ) : <p className="text-sm text-secondary">Ainda há poucas mortes para medir: {s.score.kills} de 20. A previsão de cada dia já está sendo gravada antes do resultado.</p>}
          {!!s.review.length && <p className="mt-3 text-xs text-secondary">Raros fora da lista nesta semana: {s.review.slice(0, 8).map(([n]) => n).join(', ')}{s.review.length > 8 ? ` e mais ${s.review.length - 8}` : ''}.</p>}
        </div>
      </section>
    </div>
  );
}
