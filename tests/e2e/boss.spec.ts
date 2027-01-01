import type { Page } from '@playwright/test';
import { bosses, dataLine, deadOn, dm, exact, expect, lastText, open, origin, percent, rangeText, SCRIPT, test, view, type Scenario } from './support/test';

const cells = (page: Page) => page.locator('section', { has: page.getByRole('heading', { name: 'Mortes', exact: true }) }).locator('ol > li');
const stats = (page: Page) => page.locator('main dl > div').evaluateAll((x) => Object.fromEntries(x.map((d) => [d.children[0].textContent, d.children[1].textContent])));

async function check(page: Page, scenario: Scenario, slug: string) {
  const s = view(scenario), b = s.bosses.find((x) => x.slug === slug)!, f = b.forecast;
  await open(page, scenario, `/boss/${slug}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(b.name);
  const last = b.last ? `Última morte: ${lastText(b)}` : lastText(b);
  const ago = b.last && exact(b.last) ? (b.since === 0 ? ', desde o último server save' : b.since === 1 ? ', há 1 dia' : `, há ${b.since} dias`) : '';
  await expect(page.locator('main header p').first()).toHaveText(last + ago);
  if (f) {
    const { 'Até o save': now, ...rest } = await stats(page);
    expect(rest).toEqual({ '3 dias': percent(f.next3), 'Mais provável': rangeText(f.p50) });
    if (!deadOn(b, s.today)) expect(now).toBe(percent(f.today));
    const peak = Math.max(...f.curve);
    await expect(page.locator('figcaption')).toContainText(`${percent(peak)} em `);
    await expect(page.getByText(`Confiança ${{ baixa: 'baixa', media: 'média', alta: 'alta' }[f.level]}`)).toBeVisible();
    await expect(page.getByText(`Baseado em ${dataLine(f)}`)).toBeVisible();
  } else {
    await expect(page.locator('figure')).toHaveCount(0);
    await expect(page.getByText(b.why === 'nunca-visto' ? 'Sem previsão: nenhuma morte em nenhum mundo' : 'Sem previsão até completar 4 mortes')).toBeVisible();
  }
  // calendário: cheio só com data certa, tracejado quando a data é uma faixa
  const got = await cells(page).evaluateAll((x) => x.map((e) => ({ title: e.getAttribute('title')!, dashed: getComputedStyle(e).borderStyle === 'dashed', solid: e.className.includes('bg-accent') })));
  expect(got).toHaveLength(s.coverage.filter((c) => [...new Set(s.coverage.map((x) => x.day.slice(0, 7)))].slice(-3).includes(c.day.slice(0, 7))).length);
  const months = [...new Set(s.coverage.map((c) => c.day.slice(0, 7)))].slice(-3), seen = new Map(got.map((c) => [c.title.slice(0, 5), c]));
  for (const c of s.coverage.filter((x) => months.includes(x.day.slice(0, 7)))) {
    const cell = seen.get(dm(c.day))!, sure = deadOn(b, c.day), maybe = b.kills.some((k) => k.days[0] <= c.day && c.day <= k.days[1]);
    expect(cell, c.day).toMatchObject({ solid: sure, dashed: !sure && maybe });
    const want = sure ? 'morreu' : maybe ? 'pode ter morrido neste dia' : c.status === 'aberto' ? 'em andamento' : ['sem-dados', 'sem-leitura'].includes(c.status) ? 'sem dados' : 'não morreu';
    expect(cell.title).toBe(`${dm(c.day)}: ${want}`);
  }
}

// a semente já vem pronta do build, então dá para abrir os 85 sem custo
for (let part = 0; part < 4; part++) {
  test(`os 85 bosses abrem com foto (${part + 1} de 4)`, async ({ page }) => {
    const s = view('fora-do-ar');
    for (const b of bosses.filter((_, i) => i % 4 === part)) {
      const r = await page.goto(`${origin('fora-do-ar')}/boss/${b.slug}`);
      expect(r!.status(), b.slug).toBe(200);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(b.name);
      await expect(page).toHaveTitle(`${b.name} | Dimensian`);
      const photo = page.locator('main header img');
      await expect(photo).toHaveAttribute('alt', b.name);
      await expect.poll(() => photo.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth), b.slug).toBeGreaterThan(0);
      await expect(page.locator('main header p').first()).toContainText(lastText(s.bosses.find((x) => x.slug === b.slug)!));
      await expect(page.locator('main a[target=_blank]').first()).toHaveAttribute('href', /^https:\/\/www\.tibiawiki\.com\.br\/wiki\//);
      if (b.loot?.length) await expect(page.locator('section', { has: page.getByRole('heading', { name: 'Loot' }) })).toContainText(b.loot.join(', '));
    }
  });
}

const sample: [Scenario, string[]][] = [
  ['normal', [SCRIPT.today, SCRIPT.todayTwice, SCRIPT.todayNew, SCRIPT.never, 'the-imperor', 'zulazza-the-corruptor', 'chizzoron-the-distorter']],
  ['parada', [SCRIPT.inGap, SCRIPT.never, 'the-imperor']],
  ['atrasada', [SCRIPT.inGap]],
  ['novo', [SCRIPT.today, SCRIPT.never]],
  ['um-ano', [SCRIPT.inGap]],
];
for (const [scenario, slugs] of sample) for (const slug of slugs) test(`${scenario}: a página de ${slug} bate com o modelo`, async ({ page }) => check(page, scenario, slug));

test('parada: os dias possíveis ficam tracejados e nenhum aparece como morte certa', async ({ page }) => {
  const b = view('parada').bosses.find((x) => x.slug === SCRIPT.inGap)!;
  await open(page, 'parada', `/boss/${b.slug}`);
  const dashed = await cells(page).evaluateAll((x) => x.filter((e) => getComputedStyle(e).borderStyle === 'dashed').map((e) => e.getAttribute('title')));
  expect(dashed.length).toBeGreaterThan(1);
  expect(dashed[0]).toBe(`${dm(b.last!.days[0])}: pode ter morrido neste dia`);
  expect(dashed.at(-1)).toBe(`${dm(b.last!.days[1])}: pode ter morrido neste dia`);
  await expect(page.locator('main header p').first()).not.toContainText(/há \d|server save/);
});

test('o gráfico troca o texto ao passar o mouse', async ({ page }) => {
  const f = view('normal').bosses.find((b) => b.slug === SCRIPT.never)!.forecast!;
  await open(page, 'normal', `/boss/${SCRIPT.never}`);
  const bars = page.locator('figure svg g'), text = page.locator('figcaption');
  await expect(text).toContainText('o dia mais provável');
  await bars.nth(2).hover();
  await expect(text).toHaveText(`${percent(f.curve[2])} em ${dm(new Date(Date.parse(f.start) + 2 * 864e5).toISOString().slice(0, 10))}`);
  await page.mouse.move(5, 5);
  await expect(text).toContainText('o dia mais provável');
});

test('morto hoje: a página do boss também diz "Já morreu"', async ({ page }) => {
  await open(page, 'normal', `/boss/${SCRIPT.today}`);
  await expect(page.locator('main')).toContainText('Já morreu');
});
