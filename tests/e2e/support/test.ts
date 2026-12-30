import { test as base, expect, type Page } from '@playwright/test';
import type { BossView, Kill } from '../../../lib/dimensian/types';
import type { Scenario } from './fixtures';
import { origin, regenerate } from './site';

export { expect };
export * from './site';
export { bosses, SCRIPT, type Scenario } from './fixtures';

const regenerated = new Set<string>();
/** Abre uma página. As de boss vêm do build com a semente, então são regeradas com os dados do cenário na primeira vez. */
export async function open(page: Page, s: Scenario, path: string) {
  await fresh(s, path);
  return page.goto(origin(s) + path);
}
export async function fresh(s: Scenario, path: string) {
  if (!path.startsWith('/boss/') || regenerated.has(s + path)) return;
  expect(await regenerate(s, path), `${s}${path}`).toBe(200);
  regenerated.add(s + path);
}

/** Todo teste também falha com erro de console, erro de hidratação ou pedido a outro endereço. */
export const test = base.extend<{ problems: string[]; watch: void }>({
  problems: async ({}, use) => { await use([]); },
  watch: [async ({ page, problems }, use) => {
    const analytics = /\/_vercel\/insights\/|va\.vercel-scripts\.com/; // só existe na Vercel
    const missing = new Set<string>(); // páginas 404 abertas de propósito
    const preload = /was preloaded using link preload but not used/; // tem teste próprio em layout.spec.ts
    page.on('pageerror', (e) => problems.push(`erro na página: ${e.message}`));
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !analytics.test(m.text() + m.location().url) && !preload.test(m.text()) && !missing.has(m.location().url)) problems.push(`console: ${m.text()} ${m.location().url}`); });
    page.on('request', (r) => { const u = new URL(r.url()); if (/^https?:$/.test(u.protocol) && u.hostname !== 'localhost' && !analytics.test(r.url())) problems.push(`pedido externo: ${r.url()}`); });
    page.on('response', (r) => { if (r.status() === 404 && r.request().isNavigationRequest()) missing.add(r.url()); if (r.status() >= 400 && !analytics.test(r.url()) && !r.request().isNavigationRequest()) problems.push(`${r.status()}: ${r.url()}`); });
    await use();
    expect(problems).toEqual([]);
  }, { auto: true }],
});

// Textos esperados, escritos de novo aqui de propósito: não usam lib/dimensian/format.ts.
export const dm = (day: string) => day.split('-').slice(1).reverse().join('/');
export const percent = (x: number) => (x > 0 && x < 0.01 ? '<1%' : `${Math.round(x * 100)}%`);
export const exact = (k: Kill) => k.days[0] === k.days[1];
export const deadOn = (b: Pick<BossView, 'kills'>, day: string) => b.kills.some((k) => exact(k) && k.days[0] === day);
export function lastText(b: BossView) {
  const k = b.last;
  if (!k) return b.why === 'nunca-visto' ? 'Nunca visto no RubinOT' : 'Ainda não morreu';
  const times = k.hi === null ? ` (${k.lo}x ou mais)` : k.hi !== k.lo ? ` (${k.lo} a ${k.hi}x)` : k.lo > 1 ? ` (${k.lo}x)` : '';
  return `Última morte: ${exact(k) ? dm(k.days[0]) : `entre ${dm(k.days[0])} e ${dm(k.days[1])}`}${times}`;
}
export function countText(b: BossView) {
  if (!b.last) return '';
  const lo = b.kills.reduce((s, k) => s + k.lo, 0), open = b.kills.some((k) => k.hi !== k.lo);
  return open ? `${lo} ou mais mortes` : lo === 1 ? '1 morte' : `${lo} mortes`;
}
export function rangeText([a, b]: [string | null, string | null]) {
  return !a ? 'depois de 90 dias' : !b ? `a partir de ${dm(a)}` : a === b ? dm(a) : `${dm(a)} a ${dm(b)}`;
}
const deaths = (n: number) => `${n} ${n === 1 ? 'morte' : 'mortes'}`;
export const dataLine = (f: { priorEvents: number; ownKills: number }) => (f.priorEvents ? `${deaths(f.priorEvents)} em outros mundos e ${f.ownKills} no Dimensian` : `${deaths(f.ownKills)} no Dimensian`);
/** Do server save do dia ao do dia seguinte. */
export const saves = (day: string) => `${dm(day)} às 10h a ${dm(plus(day, 1))} às 10h`;
export const plus = (day: string, n: number) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);

/** A lista principal (home ou previsões): o bloco que vem logo depois do campo de busca. */
export const list = (page: Page) => page.locator('main ul.divide-y');
export const names = (page: Page) => list(page).locator('a').evaluateAll((as) => as.map((a) => a.querySelector('span.truncate')!.textContent));
