// Gera dados SIMULADOS para cada cenário e o estado esperado, calculado por buildState com os mesmos dados.
import fs from 'node:fs';
import path from 'node:path';
import { ingest } from '../../../collector/dimensian/core.mjs';
import { buildState, score, viewTime } from '../../../lib/dimensian/state.mjs';
import { DAY, HOUR, MIN, dayStart, gameDay, snap, staleAt } from '../../../lib/dimensian/time.mjs';
import type { DimensianView } from '../../../lib/dimensian/types';

export const ROOT = path.resolve(__dirname, '../../..');
const json = (f: string) => JSON.parse(fs.readFileSync(path.join(ROOT, 'data/dimensian', f), 'utf8'));

export interface Boss { name: string; slug: string; raid?: string; image: string; loot?: string[] }
export const bosses: Boss[] = json('bosses.json');
const priors = json('priors.json');
const seed = json('seed.json');

type Reading = { t: number; total: number; b: Record<string, number[]> };
export interface Published { birth: number; mode: string; readings: Reading[]; forecasts: unknown[]; review?: unknown[]; [k: string]: unknown }
export type Expected = DimensianView;

function random(seedValue: number) {
  let s = seedValue;
  return () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
}

/** Mortes roteirizadas: aparecem em todos os cenários simulados, sempre no mesmo lugar. */
export const SCRIPT = {
  today: 'hatebreeder',           // morto hoje, tem previsão
  todayTwice: 'sir-leopold',      // morto 2x hoje
  todayNew: 'the-voice-of-ruin',  // primeira morte hoje, sem previsão
  inGap: 'mr-punish',             // morto no meio dos 3 dias parados
  never: 'yeti',                  // nunca morreu
};

interface Options {
  now: number;
  days: number;
  /** dias (0 = hoje) sem leitura no fim do período */
  skip?: (daysAgo: number) => boolean;
  /** última leitura, em ms antes de agora */
  last?: number;
  /** quantos dos dias mais recentes gravam previsão pela rotina real de coleta (lenta: recalcula tudo a cada leitura) */
  ingestDays?: number;
}

export function simulate({ now, days, skip = () => false, last = 20 * MIN, ingestDays = 0 }: Options): Published {
  const today = gameDay(now), birth = dayStart(today - days), rnd = random(5);
  const kills = new Map(bosses.map((b, i) => {
    const mean = 4 + rnd() * 18, out: number[] = [];
    for (let t = birth + rnd() * mean * DAY; t < now; t += DAY * (mean * 0.7 + rnd() * mean * 0.8)) out.push(t);
    return [b.slug, i % 4 ? out : []] as [string, number[]];
  }));
  const at = (daysAgo: number, h: number) => dayStart(today - daysAgo) + h * HOUR;
  const put = (slug: string, add: number[]) => kills.set(slug, [...(kills.get(slug) ?? []).filter((t) => t < at(6, 0)), ...add].filter((t) => t > birth).sort((a, b) => a - b));
  put(SCRIPT.today, [at(0, 2)]);
  put(SCRIPT.todayTwice, [at(0, 1), at(0, 3)]);
  kills.set(SCRIPT.todayNew, [at(0, 2)]);
  put(SCRIPT.inGap, [at(3, 5)]);
  kills.set(SCRIPT.never, []);

  const reading = (t: number): Reading => {
    const z = snap(t), b: Reading['b'] = {};
    for (const { slug } of bosses) {
      const n = (w: number) => kills.get(slug)!.filter((k) => k > z - w && k <= z && k > birth).length;
      if (n(7 * DAY)) b[slug] = [n(DAY), n(7 * DAY)];
    }
    return { t, total: Math.round(t / MIN) % 1e6, b };
  };
  const times: number[] = [];
  for (let d = days - 1; d >= 0; d--) if (!skip(d)) times.push(...[-10 * MIN, 20 * MIN].map((x) => at(d, 0) + x));
  if (!times.includes(now - last)) times.push(now - last);
  const ok = times.filter((t) => t <= now - last && t > birth);

  let pub: Published = { birth, mode: 'rolling', readings: [], forecasts: [], review: [['Criatura Nova', 1, 1]] };
  const known = new Set<number>();
  for (const t of ok) {
    const day = gameDay(t + 30 * MIN);
    if (day > today - ingestDays && !known.has(day) && known.add(day)) pub = ingest(pub, reading(t), { bosses, priors }).pub as Published;
    else pub.readings.push(reading(t));
  }
  return pub;
}

/** O mesmo cálculo de lib/dimensian/load.ts, feito fora do site. */
export function expected(pub: Published, now: number): Expected {
  const cfg = { birth: pub.birth, mode: pub.mode, resetUtcHour: pub.resetUtcHour, sightings: pub.sightings };
  const s = buildState({ readings: pub.readings, bosses, priors, cfg, now: viewTime(pub.readings, now) } as never) as unknown as DimensianView;
  return { ...s, now, staleAt: staleAt(now), score: score((pub.forecasts ?? []) as never, s as never), review: (pub.review ?? []) as never };
}

export type Scenario = 'normal' | 'parada' | 'atrasada' | 'fora-do-ar' | 'quebrada' | 'incompleta' | 'novo' | 'um-ano' | 'oscila';
interface Fixture { body: string; pub: Published; now: number; real?: boolean }

/** `now` é o relógio que o site de teste vai enxergar; cenários com a semente usam o relógio real. */
export function build(real: number): Record<Scenario, Fixture> {
  // 17h de Brasília do dia de jogo mais recente em que esse horário já passou
  let day = gameDay(real);
  if (dayStart(day) + 7 * HOUR > real) day--;
  const now = dayStart(day) + 7 * HOUR;
  const sim = (o: Omit<Options, 'now'>, at = now) => { const pub = simulate({ now: at, ...o }); return { body: JSON.stringify(pub), pub, now: at }; };
  const fallback = (body: string) => ({ body, pub: seed as Published, now: real, real: true });
  const normal = sim({ days: 35, ingestDays: 30 });
  return {
    normal,
    parada: sim({ days: 35, skip: (d) => d >= 1 && d <= 3 }),
    atrasada: sim({ days: 35, skip: (d) => d < 3, last: 3 * DAY }),
    'fora-do-ar': fallback(''),
    quebrada: fallback('{"birth": 1798030800000, "readings": [{"t": 17'),
    incompleta: fallback(JSON.stringify({ birth: seed.birth, mode: 'rolling' })),
    novo: sim({ days: 1, skip: () => true }),
    'um-ano': sim({ days: 365 }),
    oscila: normal,
  };
}
