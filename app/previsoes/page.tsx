import type { Metadata } from 'next';
import Link from 'next/link';
import ForecastList, { type ForecastRow } from '@/components/ForecastList';
import KeepFresh from '@/components/KeepFresh';
import Status from '@/components/Status';
import { addDays, br, diedOn, pct } from '@/lib/dimensian/format';
import { loadDimensian } from '@/lib/dimensian/load';

export const revalidate = 900;
export const metadata: Metadata = { title: 'Previsões' };

export default async function ForecastPage() {
  const s = await loadDimensian();
  const rows: ForecastRow[] = s.bosses.flatMap(({ name, slug, image, kills, forecast }) => (forecast ? [{ name, slug, image, forecast, dead: diedOn({ kills }, s.today) }] : []));
  const none = s.bosses.filter((b) => !b.forecast);

  return (
    <div className="space-y-8">
      <KeepFresh staleAt={s.staleAt} />
      <header>
        <h1 className="text-2xl font-medium">Previsões</h1>
        <p className="mt-1 text-sm text-secondary">Chance de morrer até {br(addDays(s.today, 1))} às 10h e em cada um dos próximos 14 dias</p>
      </header>
      <Status view={s} />
      <ForecastList bosses={rows} today={s.today} />
      <section className="space-y-2 text-sm text-secondary">
        <h2 className="sr-only">Sobre as previsões</h2>
        <p>{s.score.kills >= 20
          ? `Os 10 mais prováveis de cada dia incluíram ${pct(s.score.top10Rate ?? 0)} das ${s.score.kills} mortes, em ${s.score.days} dias`
          : `O acerto aparece aqui depois de 20 mortes previstas (${s.score.kills} até agora)`}</p>
        {!!none.length && (
          <details>
            <summary className="cursor-pointer hover:text-primary">{none.length} bosses sem previsão, por falta de histórico</summary>
            <p className="mt-2">{none.map((b, i) => <span key={b.slug}>{i > 0 && ', '}<Link href={`/boss/${b.slug}`} className="underline hover:text-primary" prefetch={false}>{b.name}</Link></span>)}</p>
          </details>
        )}
      </section>
    </div>
  );
}
