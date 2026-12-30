import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import Confidence from '@/components/Confidence';
import CurveChart from '@/components/CurveChart';
import bosses from '@/data/dimensian/bosses.json';
import { br, diedOn, killText, pct, windowText } from '@/lib/dimensian/format';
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
  const mark = (day: string) => {
    if (diedOn(b, day)) return ['bg-purple-600 text-white font-semibold', 'morreu'];
    if (b.kills.some((k) => k.days[0] <= day && k.days[1] >= day)) return ['border border-dashed border-purple-400 text-white', 'pode ter morrido neste dia'];
    const st = status.get(day);
    if (!st) return ['text-white/60', 'fora do período'];
    if (st === 'sem-dados' || st === 'sem-leitura' || st === 'aberto') return ['text-white/60', st === 'aberto' ? 'em andamento' : 'sem dados'];
    return ['bg-white/5 text-secondary', 'não morreu'];
  };

  return (
    <div className="space-y-8">
      <Link href="/" className="inline-flex items-center gap-2 text-sm text-secondary hover:text-white"><ArrowLeft size={16} /> Bosses</Link>
      <header className="flex items-center gap-5">
        <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl border border-border bg-surface"><img src={b.image} alt={b.name} className="max-h-16 max-w-16 object-contain" /></span>
        <div>
          <h1 className="text-2xl font-bold text-white">{b.name}</h1>
          <p className="mt-1 text-sm text-secondary">
            {b.last ? `Última morte: ${killText(b.last)}` : 'Ainda não morreu'}
            {b.last && b.since !== null && b.last.days[0] === b.last.days[1] && `, ${b.since === 0 ? 'hoje' : b.since === 1 ? 'há 1 dia' : `há ${b.since} dias`}`}
          </p>
          <a href={b.wiki} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1.5 text-sm text-purple-400 hover:text-purple-300">Ver na TibiaWiki <ExternalLink size={13} /></a>
        </div>
      </header>

      {f ? (
        <section className="rounded-xl border border-border bg-surface p-5 space-y-5">
          <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {[['Hoje', diedOn(b, s.today) ? 'Morto hoje' : pct(f.today)], ['Próximos 3 dias', pct(f.next3)], ['Mais provável (50%)', windowText(f.p50)], ['Faixa ampla (80%)', windowText(f.p80)]].map(([k, v]) => (
              <div key={k}><dt className="text-xs text-secondary">{k}</dt><dd className="mt-1 text-lg font-semibold text-white tabular-nums">{v}</dd></div>
            ))}
          </dl>
          <CurveChart start={f.start} curve={f.curve} />
          <div className="space-y-1">
            <p className="text-sm text-secondary">Confiança: <Confidence level={f.level} /></p>
            <p className="text-sm text-secondary">
              {f.intervals
                ? `Usa ${f.intervals} ${f.intervals === 1 ? 'intervalo' : 'intervalos'} do Dimensian${f.priorEvents ? `, com peso maior, e ${f.priorEvents} mortes de outros mundos` : ''}.`
                : `Ainda não há intervalo entre mortes no Dimensian, então usa ${f.priorEvents} mortes de outros mundos.`}
            </p>
          </div>
        </section>
      ) : (
        <p className="rounded-xl border border-border bg-surface px-5 py-4 text-sm text-secondary">
          {b.why === 'mecanica' ? 'Este boss depende de uma mecânica do servidor, e não de tempo. Aqui só registramos as mortes.' : 'Não há histórico suficiente para prever. A previsão começa depois de 4 mortes no Dimensian.'}
        </p>
      )}

      <section>
        <h2 className="mb-3 text-base font-semibold text-white">Mortes por dia de jogo</h2>
        <div className="flex flex-wrap gap-8">
          {months.map((m) => {
            const [y, mo] = m.split('-').map(Number), first = new Date(Date.UTC(y, mo - 1, 1)).getUTCDay(), n = new Date(Date.UTC(y, mo, 0)).getUTCDate();
            return (
              <div key={m}>
                <h3 className="mb-2 text-sm text-secondary">{MONTHS[mo - 1]} {y}</h3>
                <div className="mb-1 grid grid-cols-7 gap-1 text-center text-[11px] text-secondary" aria-hidden>{[...'DSTQQSS'].map((d, i) => <span key={i}>{d}</span>)}</div>
                <ol className="grid grid-cols-7 gap-1">
                  {Array.from({ length: n }, (_, i) => {
                    const day = `${m}-${String(i + 1).padStart(2, '0')}`, [cls, label] = mark(day);
                    return <li key={day} title={`${br(day)}: ${label}`} style={i === 0 ? { gridColumnStart: first + 1 } : undefined} className={`flex h-9 w-9 items-center justify-center rounded-md text-xs tabular-nums ${cls}`}>{i + 1}</li>;
                  })}
                </ol>
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-xs text-secondary">Cada dia vai das 10h às 10h do dia seguinte. Roxo: morreu nesse dia. Contorno tracejado: morreu em algum desses dias, sem saber qual.</p>
      </section>

      {!!b.loot?.length && <section><h2 className="mb-2 text-base font-semibold text-white">Loot</h2><p className="text-sm text-secondary">{b.loot.join(', ')}</p></section>}
    </div>
  );
}
