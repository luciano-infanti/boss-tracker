import fs from 'node:fs';
import path from 'node:path';
import type { DimensianView } from '../../../lib/dimensian/types';
import { ROOT, type Scenario } from './fixtures';

export const WORK = path.join(ROOT, '.e2e');
export const FIXTURE_PORT = 4100;
export const PORTS: Record<Scenario, number> = { normal: 4101, parada: 4102, atrasada: 4103, 'fora-do-ar': 4104, quebrada: 4105, incompleta: 4106, novo: 4107, 'um-ano': 4108, oscila: 4109 };
export const origin = (s: Scenario) => `http://localhost:${PORTS[s]}`;

/** Estado que o site deveria mostrar, calculado fora dele com os mesmos dados. */
export const view = (s: Scenario): DimensianView => JSON.parse(fs.readFileSync(path.join(WORK, `${s}.expected.json`), 'utf8'));

/** Regera uma página já pronta, lendo a fonte de novo (o mesmo que res.revalidate faz). */
export async function regenerate(s: Scenario, page: string) {
  const id = JSON.parse(fs.readFileSync(path.join(WORK, s, '.next/prerender-manifest.json'), 'utf8')).preview.previewModeId;
  const r = await fetch(origin(s) + page, { headers: { 'x-prerender-revalidate': id }, redirect: 'manual' });
  await r.arrayBuffer();
  return r.status;
}
export const source = (s: Scenario, state: 'up' | 'down') => fetch(`http://127.0.0.1:${FIXTURE_PORT}/${s}/${state}`);
