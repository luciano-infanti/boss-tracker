import { AlertTriangle } from 'lucide-react';
import type { DimensianView, Kill } from '@/lib/dimensian/types';
import { killText, when } from '@/lib/dimensian/format';

type Found = DimensianView['gaps'][number]['found'];

function byDate(found: Found) {
  const groups = new Map<string, string[]>();
  const end = (k: Kill) => k.days[1] + k.days[0];
  for (const f of [...found].sort((a, b) => end(a).localeCompare(end(b)))) groups.set(killText(f), [...(groups.get(killText(f)) ?? []), f.name]);
  return [...groups];
}

/** Avisos sobre a coleta: parada agora, ou voltou depois de dias parada. */
export default function Status({ view: s, gaps = false }: { view: DimensianView; gaps?: boolean }) {
  if (!s.lastReading || s.now - s.lastReading > 26 * 3600_000) return (
    <p role="alert" className="flex gap-2 text-sm">
      <AlertTriangle size={16} strokeWidth={1.5} className="mt-0.5 shrink-0 text-accent" aria-hidden />
      Sem coleta há mais de um dia. Uma leitura em até 7 dias recupera o que faltou.
    </p>
  );
  const gap = s.gaps.at(-1);
  if (!gaps || !gap || s.now - gap.to > 3 * 86400_000) return null;
  return (
    <section className="text-sm">
      <p>
        Coleta parada por {gap.missed} {gap.missed === 1 ? 'dia' : 'dias'}, de {when(gap.from)} a {when(gap.to)}
        {gap.lost && '. Parte desse período ficou sem dados'}
      </p>
      {!!gap.found.length && (
        <dl className="mt-2 space-y-2">
          {byDate(gap.found).map(([date, names]) => (
            <div key={date} className="md:flex md:gap-3">
              <dt className="shrink-0 first-letter:uppercase md:w-44">{date}</dt>
              <dd className="text-secondary">{names.join(', ')}</dd>
            </div>
          ))}
        </dl>
      )}
      {!!gap.maybe.length && <p className="mt-2 text-secondary">Talvez{gap.found.length ? ' também' : ''}: {gap.maybe.map((b) => b.name).join(', ')}</p>}
      {!gap.found.length && !gap.maybe.length && !gap.lost && <p className="mt-1 text-secondary">Nenhum boss morreu nesse tempo</p>}
    </section>
  );
}
