import Link from 'next/link';
import BossList from '@/components/BossList';
import KeepFresh from '@/components/KeepFresh';
import Status from '@/components/Status';
import { addDays, br, dayRange, diedOn, when } from '@/lib/dimensian/format';
import { loadDimensian } from '@/lib/dimensian/load';
import { gameDay, keyToDay, snap } from '@/lib/dimensian/time.mjs';
import type { BossView, DayStatus } from '@/lib/dimensian/types';

export const revalidate = 900;

const DAY: Record<DayStatus, [string, string]> = {
  lido: ['bg-emerald-500', 'lido'],
  recuperado: ['bg-emerald-500/40', 'recuperado depois, com dia exato'],
  estimado: ['bg-amber-400', 'recuperado depois, com dia aproximado'],
  'sem-dados': ['bg-rose-500', 'sem dados'],
  'sem-leitura': ['bg-white/15', 'esperando leitura'],
  aberto: ['bg-white/15', 'em andamento'],
};

function Killed({ day, bosses, label }: { day: string; bosses: BossView[]; label: string }) {
  const dead = bosses.filter((b) => diedOn(b, day));
  const maybe = bosses.filter((b) => !dead.includes(b) && b.kills.some((k) => k.days[0] <= day && k.days[1] >= day));
  return (
    <section>
      <h2 className="mb-3 font-semibold text-white">{label}</h2>
      {dead.length ? (
        <ul className="flex flex-wrap gap-2">
          {dead.map((b) => (
            <li key={b.slug}>
              <Link href={`/boss/${b.slug}`} prefetch={false} className="flex items-center gap-2 rounded-lg border border-border bg-surface py-1.5 pl-2 pr-3 text-sm text-white hover:bg-surface-hover">
                <img src={b.image} alt="" loading="lazy" className="h-8 w-8 object-contain" />{b.name}
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-secondary">Nenhuma morte confirmada.</p>}
      {!!maybe.length && <p className="mt-3 text-sm text-secondary">Podem ter morrido nesse dia, sem data exata: {maybe.map((b) => b.name).join(', ')}.</p>}
    </section>
  );
}

export default async function HomePage() {
  const s = await loadDimensian();
  // o dia mais recente antes de hoje de que já sabemos algo: lido até o fim, ou com morte confirmada
  const previous = s.coverage.filter((c) => c.day < s.today && (c.status !== 'sem-leitura' || s.bosses.some((b) => diedOn(b, c.day)))).at(-1)?.day;
  const readToday = s.lastReading !== null && gameDay(snap(s.lastReading)) >= keyToDay(s.today);
  const days = s.coverage.slice(-30);
  const rows = s.bosses.map(({ name, slug, image, kills, last, why, forecast }) => ({ name, slug, image, kills, last, why, today: forecast?.today ?? null, dead: diedOn({ kills }, s.today) }));

  return (
    <div className="space-y-8">
      <KeepFresh staleAt={s.staleAt} />
      <header>
        <h1 className="text-2xl font-bold text-white">Bosses do Dimensian</h1>
        <p className="mt-1 text-sm text-secondary">{s.lastReading ? `Última leitura em ${when(s.lastReading)}.` : 'Nenhuma leitura ainda.'} As datas seguem o server save: uma morte às 3h de {br(s.today)} conta em {br(addDays(s.today, -1))}.</p>
      </header>
      <Status view={s} gaps />
      {/* a leitura das 9h50 fecha o dia anterior; só há o que mostrar de hoje se alguém coletou depois das 10h */}
      {readToday && <Killed day={s.today} bosses={s.bosses} label={`Mortos desde o server save de ${br(s.today)}, 10h`} />}
      {previous && <Killed day={previous} bosses={s.bosses} label={`Mortos de ${dayRange(previous)}`} />}
      <section>
        <h2 className="mb-3 font-semibold text-white">Todos os bosses</h2>
        <BossList bosses={rows} />
      </section>
      <section>
        <h2 className="mb-3 font-semibold text-white">Coleta nos últimos {days.length} dias</h2>
        <ol className="flex flex-wrap gap-1">
          {days.map((d) => <li key={d.day} title={`${br(d.day)}: ${DAY[d.status][1]}`} aria-label={`${br(d.day)}: ${DAY[d.status][1]}`} className={`h-5 w-5 rounded ${DAY[d.status][0]}`} />)}
        </ol>
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-secondary">
          {([...new Set(days.map((d) => d.status))] as DayStatus[]).map((k) => (
            <li key={k} className="flex items-center gap-2"><span className={`h-2.5 w-2.5 rounded-sm ${DAY[k][0]}`} />{DAY[k][1]}: {days.filter((d) => d.status === k).length}</li>
          ))}
        </ul>
        {!!s.divergences.length && <p className="mt-3 text-xs text-secondary">Números do RubinOT que não fecharam: {s.divergences.slice(-3).map((d) => `${d.name} em ${when(d.t)}`).join('; ')}.</p>}
      </section>
    </div>
  );
}
