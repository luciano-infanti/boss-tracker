import 'server-only';
import { cache } from 'react';
import bosses from '@/data/dimensian/bosses.json';
import priors from '@/data/dimensian/priors.json';
import seed from '@/data/dimensian/seed.json';
import { buildState, score } from './state.mjs';
import type { DimensianView } from './types';

// O Mac publica as leituras nesta branch. Assim o site atualiza sem novo deploy.
const SOURCE = process.env.DIMENSIAN_DATA_URL
  ?? 'https://raw.githubusercontent.com/luciano-infanti/boss-tracker/dimensian-data/published.json';

async function published() {
  try {
    const r = await fetch(SOURCE, { next: { revalidate: 900 } });
    if (r.ok) return await r.json();
  } catch { /* sem rede: usa a leitura inicial que vai junto com o site */ }
  return seed;
}

export const loadDimensian = cache(async (): Promise<DimensianView> => {
  const pub = await published();
  const cfg = { birth: pub.birth, mode: pub.mode, resetUtcHour: pub.resetUtcHour, sightings: pub.sightings };
  const now = Date.now();
  const state = buildState({ readings: pub.readings, bosses, priors, cfg, now }) as unknown as Omit<DimensianView, 'now' | 'score' | 'review'>;
  return { ...state, now, score: score(pub.forecasts ?? [], state), review: pub.review ?? [] };
});
