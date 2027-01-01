import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import CurveChart from '@/components/CurveChart';
import KeepFresh from '@/components/KeepFresh';
import bosses from '@/data/dimensian/bosses.json';
import { LEVEL, br, dataText, diedOn, killText, never, pct, windowText } from '@/lib/dimensian/format';
import { loadDimensian } from '@/lib/dimensian/load';

export const revalidate = 900;
export const dynamicParams = false;
export const generateStaticParams = () => bosses.map((b) => ({ slug: b.slug }));
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return { title: `${bosses.find((b) => b.slug === slug)?.name ?? 'Boss'}` };
}

const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

export default async function BossPage({ params }: Props) {
  const { slug } = await params;
  const s = await loadDimensian();
  const b = s.bosses.find((x) => x.slug === slug);
  if (!b) notFound();
  const f = b.forecast;

  const status = new Map(s.coverage.map((c) => [c.day, c.status]));
  const months = [...new Set(s.coverage.map((c) => c.day.slice(0, 7)))].slice(-3);
  const unsure = b.kills.some((k) => k.days[0] !== k.days[1]);
  const mark = (day: string) => {
    if (diedOn(b, day)) return ['bg-accent text-background font-medium', 'morreu'];
    if (b.kills.some((k) => k.days[0] <= day && k.days[1] >= day)) return ['border border-dashed border-accent', 'pode ter morrido neste dia'];
    const st = status.get(day)!;
    return ['text-secondary', st === 'aberto' ? 'em andamento' : st === 'sem-dados' || st === 'sem-leitura' ? 'sem dados' : 'não morreu'];
  };

  return (
    <div className="space-y-10">
      <KeepFresh staleAt={s.staleAt} />
      <header className="flex items-center gap-4">
        <img src={b.image} alt={b.name} className="h-16 w-16 shrink-0 object-contain" />
        <div>
          <h1 className="text-2xl font-medium">{b.name}</h1>
          <p className="mt-1 text-sm text-secondary">
            {b.last ? `Última morte: ${killText(b.last)}` : never(b)}
            {b.last && b.since !== null && b.last.days[0] === b.last.days[1] && `, ${b.since === 0 ? 'desde o último server save' : b.since === 1 ? 'há 1 dia' : `há ${b.since} dias`}`}
          </p>
          {b.note && <p className="mt-1 text-sm text-secondary">{b.note}</p>}
        </div>
      </header>

      {f ? (
        <section className="space-y-6">
          <h2 className="sr-only">Previsão</h2>
          <dl className="flex flex-wrap gap-x-10 gap-y-4">
            {[['Até o save', diedOn(b, s.today) ? 'Já morreu' : pct(f.today)], ['3 dias', pct(f.next3)], ['Mais provável', windowText(f.p50)]].map(([k, v]) => (
              <div key={k}><dt className="text-xs text-secondary">{k}</dt><dd className="mt-1 text-xl font-medium tabular-nums">{v}</dd></div>
            ))}
          </dl>
          <CurveChart start={f.start} curve={f.curve} />
          <p className="text-sm text-secondary">Confiança {LEVEL[f.level].label}: {LEVEL[f.level].hint}. Baseado em {dataText(f)}.</p>
        </section>
      ) : (
        <p className="text-sm text-secondary">{b.why === 'nunca-visto' ? 'Sem previsão: nenhuma morte em nenhum mundo do RubinOT' : 'Sem previsão até completar 4 mortes no Dimensian'}</p>
      )}

      <section>
        <h2 className="mb-4 font-medium">Mortes</h2>
        <div className="flex flex-wrap gap-8">
          {months.map((m) => {
            const days = s.coverage.map((c) => c.day).filter((d) => d.startsWith(m)), [y, mo] = m.split('-').map(Number);
            return (
              <div key={m}>
                <h3 className="mb-2 text-sm text-secondary">{MONTHS[mo - 1]} {y}</h3>
                <div className="mb-1 grid grid-cols-7 gap-1 text-center text-xs text-secondary" aria-hidden>{[...'DSTQQSS'].map((d, i) => <span key={i}>{d}</span>)}</div>
                <ol className="grid grid-cols-7 gap-1">
                  {days.map((day, i) => {
                    const [cls, label] = mark(day);
                    return <li key={day} title={`${br(day)}: ${label}`} style={i === 0 ? { gridColumnStart: new Date(`${day}T00:00:00Z`).getUTCDay() + 1 } : undefined} className={`flex h-9 w-9 items-center justify-center rounded text-sm tabular-nums ${cls}`}>{Number(day.slice(8))}</li>;
                  })}
                </ol>
              </div>
            );
          })}
        </div>
        <p className="mt-4 text-xs text-secondary">Cada dia começa às 10h{unsure && '. Tracejado: data incerta'}</p>
      </section>

      {!!b.loot?.length && <section><h2 className="mb-2 font-medium">Loot</h2><p className="text-sm text-secondary">{b.loot.join(', ')}</p></section>}
      <a href={b.wiki} target="_blank" rel="noopener noreferrer" className="inline-block text-sm text-secondary underline hover:text-primary">Ver na TibiaWiki</a>
    </div>
  );
}
