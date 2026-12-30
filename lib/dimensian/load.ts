import 'server-only';
import { cache } from 'react';
import bosses from '@/data/dimensian/bosses.json';
import priors from '@/data/dimensian/priors.json';
import seed from '@/data/dimensian/seed.json';
import { buildState, score, viewTime } from './state.mjs';
import { gameDay, staleAt } from './time.mjs';
import type { DimensianView } from './types';

// O Mac publica as leituras nesta branch. Assim o site atualiza sem novo deploy.
const SOURCE = process.env.DIMENSIAN_DATA_URL
  ?? 'https://raw.githubusercontent.com/luciano-infanti/boss-tracker/dimensian-data/published.json';

async function published(): Promise<string> {
  try {
    const r = await fetch(SOURCE, { next: { revalidate: Math.max(1, Math.ceil((staleAt(Date.now()) - Date.now()) / 1000)) } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const text = await r.text(), pub = JSON.parse(text);
    if (!Array.isArray(pub?.readings) || !Number.isFinite(pub.birth)) throw new Error('formato inesperado');
    return text;
  } catch (e) {
    // No ar, falhar faz o Next manter a última página boa. A leitura inicial só serve para o build e o desenvolvimento.
    if (process.env.NODE_ENV === 'production' && process.env.NEXT_PHASE !== 'phase-production-build') throw new Error('Não consegui ler os dados publicados', { cause: e });
    return JSON.stringify(seed);
  }
}

type View = Omit<DimensianView, 'now' | 'staleAt'>;
let last: { key: string; view: View } | null = null; // o cálculo só muda com leitura nova ou na virada do dia

export const loadDimensian = cache(async (): Promise<DimensianView> => {
  const text = await published(), now = Date.now(), pub = JSON.parse(text), at = viewTime(pub.readings, now), key = gameDay(at) + text;
  if (last?.key !== key) {
    const cfg = { birth: pub.birth, mode: pub.mode, resetUtcHour: pub.resetUtcHour, sightings: pub.sightings };
    const state = buildState({ readings: pub.readings, bosses, priors, cfg, now: at }) as unknown as Omit<View, 'score' | 'review'>;
    last = { key, view: { ...state, score: score(pub.forecasts ?? [], state), review: pub.review ?? [] } };
  }
  return { ...last.view, now, staleAt: staleAt(now) };
});
