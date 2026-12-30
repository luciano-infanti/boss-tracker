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
    <p role="alert" className="flex gap-3 rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-sm text-white">
      <AlertTriangle size={18} className="shrink-0 text-amber-400" aria-hidden />
      A coleta não roda há mais de um dia. As chances já consideram que algum boss pode ter morrido nesse tempo. A próxima leitura recupera o que faltou, se vier em até 7 dias.
    </p>
  );
  const gap = s.gaps.at(-1);
  if (!gaps || !gap || s.now - gap.to > 3 * 86400_000) return null;
  return (
    <section className="rounded-xl border border-border bg-surface px-4 py-3 text-sm">
      <p className="text-white">
        A coleta ficou {gap.missed} {gap.missed === 1 ? 'dia' : 'dias'} parada, de {when(gap.from)} a {when(gap.to)}.
        {gap.lost && ' Passou de 7 dias, então parte desse período ficou sem dados.'}
      </p>
      {!!gap.found.length && (
        <dl className="mt-2 space-y-2">
          {byDate(gap.found).map(([date, names]) => (
            <div key={date} className="md:flex md:gap-3">
              <dt className="shrink-0 text-white first-letter:uppercase md:w-44">{date}</dt>
              <dd className="text-secondary">{names.join(', ')}</dd>
            </div>
          ))}
        </dl>
      )}
      {!!gap.maybe.length && <p className="mt-2 text-secondary">{gap.found.length ? 'Também podem ter morrido' : 'Podem ter morrido'}, sem certeza: {gap.maybe.map((b) => b.name).join(', ')}.</p>}
      {!gap.found.length && !gap.maybe.length && !gap.lost && <p className="mt-1 text-secondary">Nenhum boss da lista morreu nesse tempo.</p>}
    </section>
  );
}
