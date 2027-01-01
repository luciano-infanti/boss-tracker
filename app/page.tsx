import Link from 'next/link';
import BossList from '@/components/BossList';
import KeepFresh from '@/components/KeepFresh';
import Status from '@/components/Status';
import { br, diedOn, when } from '@/lib/dimensian/format';
import { loadDimensian } from '@/lib/dimensian/load';
import { gameDay, keyToDay, snap } from '@/lib/dimensian/time.mjs';
import type { BossView, DayStatus } from '@/lib/dimensian/types';

export const revalidate = 900;

const OK = ['bg-secondary', 'com dados'], WAIT = ['bg-raised', 'aguardando'];
const DAY: Record<DayStatus, string[]> = {
  lido: OK,
  recuperado: OK,
  estimado: ['border border-dashed border-secondary', 'data aproximada'],
  'sem-dados': ['bg-rose-500', 'sem dados'],
  'sem-leitura': WAIT,
  aberto: WAIT,
};

function Killed({ day, bosses, label, hours }: { day: string; bosses: BossView[]; label: string; hours: string }) {
  const dead = bosses.filter((b) => diedOn(b, day));
  const maybe = bosses.filter((b) => !dead.includes(b) && b.kills.some((k) => k.days[0] <= day && k.days[1] >= day));
  return (
    <section>
      <div className="mb-4 flex items-baseline gap-2"><h2 className="font-medium">{label}</h2><span className="text-sm text-secondary">{hours}</span></div>
      {dead.length ? (
        <ul className="grid grid-cols-3 gap-x-4 gap-y-5 sm:grid-cols-5">
          {dead.map((b) => (
            <li key={b.slug}>
              <Link href={`/boss/${b.slug}`} prefetch={false} className="block text-sm hover:underline">
                <img src={b.image} alt="" loading="lazy" className="mb-2 h-16 w-16 object-contain" />{b.name}
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-secondary">Nenhuma morte confirmada</p>}
      {!!maybe.length && <p className="mt-4 text-sm text-secondary">Talvez também, sem data exata: {maybe.map((b) => b.name).join(', ')}</p>}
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
    <div className="space-y-10">
      <KeepFresh staleAt={s.staleAt} />
      <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h1 className="text-2xl font-medium">Bosses</h1>
        <p className="text-sm text-secondary">{s.lastReading ? `Lido em ${when(s.lastReading)}` : 'Nenhuma leitura ainda'}</p>
      </header>
      <Status view={s} gaps />
      {/* a leitura das 9h50 fecha o dia anterior; só há o que mostrar de hoje se alguém coletou depois das 10h */}
      {readToday && <Killed day={s.today} bosses={s.bosses} label={`Mortos em ${br(s.today)}`} hours="desde as 10h" />}
      {previous && <Killed day={previous} bosses={s.bosses} label={`Mortos em ${br(previous)}`} hours="das 10h às 10h" />}
      <section>
        <h2 className="sr-only">Todos os bosses</h2>
        <BossList bosses={rows} />
      </section>
      <section className="text-xs text-secondary">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h2>Coleta</h2>
          <ol className="flex flex-wrap gap-1">
            {days.map((d) => <li key={d.day} title={`${br(d.day)}: ${DAY[d.status][1]}`} aria-label={`${br(d.day)}: ${DAY[d.status][1]}`} className={`h-3 w-3 rounded-sm ${DAY[d.status][0]}`} />)}
          </ol>
          <ul className="flex flex-wrap gap-x-4 gap-y-1">
            {[...new Set(days.map((d) => DAY[d.status]))].filter((x) => x !== OK && x !== WAIT).map(([color, label]) => (
              <li key={label} className="flex items-center gap-2"><span className={`h-3 w-3 rounded-sm ${color}`} />{label}</li>
            ))}
          </ul>
        </div>
        {!!s.divergences.length && <p className="mt-2">Números do RubinOT que não fecharam: {s.divergences.slice(-3).map((d) => `${d.name} em ${when(d.t)}`).join('; ')}</p>}
      </section>
    </div>
  );
}
