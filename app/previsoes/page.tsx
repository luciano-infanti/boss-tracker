import type { Metadata } from 'next';
import Link from 'next/link';
import ForecastList, { type ForecastRow } from '@/components/ForecastList';
import KeepFresh from '@/components/KeepFresh';
import Status from '@/components/Status';
import { dayRange, diedOn, pct } from '@/lib/dimensian/format';
import { loadDimensian } from '@/lib/dimensian/load';

export const revalidate = 900;
export const metadata: Metadata = { title: 'Previsões' };

export default async function ForecastPage() {
  const s = await loadDimensian();
  const rows: ForecastRow[] = s.bosses.flatMap(({ name, slug, image, kills, last, raid, forecast }) => (forecast ? [{ name, slug, image, last, raid, forecast, dead: diedOn({ kills }, s.today) }] : []));
  const none = (why: string) => s.bosses.filter((b) => !b.forecast && b.why === why);

  return (
    <div className="space-y-8">
      <KeepFresh staleAt={s.staleAt} />
      <header>
        <h1 className="text-2xl font-bold text-white">Previsões</h1>
        <p className="mt-1 text-sm text-secondary">Chance de cada boss morrer de {dayRange(s.today)}, entre um server save e o outro. A faixa mostra os próximos 14 dias: quanto mais clara, maior a chance.</p>
        <p className="mt-1 text-sm text-secondary">A confiança mede se o boss nasce em intervalos regulares. Quem nasce quase ao acaso fica com confiança baixa, mesmo com muitas mortes no histórico.</p>
      </header>
      <Status view={s} />
      <ForecastList bosses={rows} today={s.today} />
      <section>
        <h2 className="mb-2 font-semibold text-white">Acerto</h2>
        <p className="text-sm text-secondary">
          {s.score.kills >= 20
            ? <>Os 10 bosses mais prováveis de cada dia incluíram <strong className="text-white">{pct(s.score.top10Rate ?? 0)}</strong> das {s.score.kills} mortes, em {s.score.days} dias.</>
            : <>Ainda há poucas mortes para medir: {s.score.kills} de 20.</>} A previsão é gravada antes do resultado.
        </p>
      </section>
      <section>
        <h2 className="mb-2 font-semibold text-white">Sem previsão</h2>
        {([['sem-historico', 'Falta histórico. A previsão começa com 4 mortes no Dimensian'], ['nunca-visto', 'Nunca vistos no RubinOT, nem no Dimensian nem nos 14 mundos antigos']] as const).filter(([why]) => none(why).length).map(([why, label]) => (
          <p key={why} className="mb-2 text-sm text-secondary">
            {label}: {none(why).map((b, i) => <span key={b.slug}>{i > 0 && ', '}<Link href={`/boss/${b.slug}`} className="text-white underline decoration-white/30 underline-offset-2 hover:decoration-white" prefetch={false}>{b.name}</Link></span>)}.
          </p>
        ))}
      </section>
    </div>
  );
}
