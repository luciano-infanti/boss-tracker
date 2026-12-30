import AxeBuilder from '@axe-core/playwright';
import { expect, list, open, SCRIPT, test, type Scenario } from './support/test';

const PAGES: [Scenario, string][] = [['parada', '/'], ['parada', '/previsoes'], ['parada', `/boss/${SCRIPT.inGap}`], ['normal', `/boss/${SCRIPT.todayMechanic}`]];

for (const width of [320, 390, 768, 1280]) {
  test(`${width}px: sem rolagem horizontal e nada cortado`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    for (const [s, path] of PAGES) {
      await open(page, s, path);
      const bad = await page.evaluate(() => {
        const w = document.documentElement.clientWidth;
        return [document.documentElement.scrollWidth > w ? 'a página rola para o lado' : '', ...[...document.querySelectorAll('main *, header *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > w + 1 || r.left < -1); }).map((e) => `${e.tagName} ${e.textContent?.slice(0, 40)}`)].filter(Boolean);
      });
      expect(bad, path).toEqual([]);
    }
  });
}

test('320px: as datas do gráfico não se sobrepõem', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await open(page, 'parada', `/boss/${SCRIPT.inGap}`);
  const boxes = await page.locator('figure > div > span').evaluateAll((x) => x.map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.right]; }));
  expect(boxes.length).toBeGreaterThan(3);
  for (let i = 1; i < boxes.length; i++) expect(boxes[i][0], `rótulo ${i}`).toBeGreaterThan(boxes[i - 1][1]);
});

test('nenhuma imagem é baixada à toa por causa do pré-carregamento de links', async ({ page }) => {
  const extra: string[] = [];
  page.on('request', (r) => { if (r.resourceType() === 'image') extra.push(new URL(r.url()).pathname); });
  await open(page, 'normal', `/boss/${SCRIPT.today}`);
  await page.waitForLoadState('networkidle');
  expect([...new Set(extra)].filter((p) => p.includes('/bosses/'))).toEqual([`/dimensian/bosses/${SCRIPT.today}.gif`]);
});

test('teclado: menu, filtros, busca e lista, com foco visível', async ({ page }) => {
  await open(page, 'normal', '/');
  const focus = () => page.evaluate(() => { const e = document.activeElement as HTMLElement, s = getComputedStyle(e); return { text: e.getAttribute('aria-label') ?? e.textContent, ring: s.outlineStyle === 'solid' && parseFloat(s.outlineWidth) >= 2 }; });
  for (const text of ['Dimensian', 'Bosses', 'Previsões']) { await page.keyboard.press('Tab'); expect(await focus()).toEqual({ text, ring: true }); }
  const chips = await page.locator('main section').filter({ hasText: /^Mortos/ }).getByRole('link').count();
  for (let i = 0; i < chips; i++) await page.keyboard.press('Tab');
  await page.keyboard.press('Tab'); expect((await focus()).text).toBe('Todos (102)');
  await page.keyboard.press('Tab'); await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: /^Já morreram/ })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
  expect(await focus()).toEqual({ text: 'Buscar boss', ring: true });
  await page.keyboard.type('hatebreeder');
  await expect(list(page).getByRole('link')).toHaveCount(1);
  await page.keyboard.press('Tab');
  expect((await focus()).ring).toBe(true);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/boss\/hatebreeder$/);
});

test('teclado: o foco não some atrás do menu fixo', async ({ page }) => {
  await open(page, 'normal', '/');
  await list(page).getByRole('link').nth(40).focus();
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('Shift+Tab');
    const [top, bar] = await page.evaluate(() => [document.activeElement!.getBoundingClientRect().top, document.querySelector('header')!.getBoundingClientRect().bottom]);
    expect(top, `passo ${i + 1}`).toBeGreaterThanOrEqual(bar - 1);
  }
});

for (const [s, path] of [...PAGES, ['normal', '/nada'] as [Scenario, string]]) {
  test(`acessibilidade ${path}: estrutura`, async ({ page }) => {
    await open(page, s, path);
    const r = await new AxeBuilder({ page }).disableRules(['color-contrast']).analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.length}x ${v.nodes[0].html.slice(0, 160)}`)).toEqual([]);
    await expect(page.getByRole('main')).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR');
  });
    test(`acessibilidade ${path}: contraste`, async ({ page }) => {
    await open(page, s, path);
    const r = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
    expect(r.violations.flatMap((v) => v.nodes.filter((n) => !n.html.includes('fora do período')).map((n) => `${n.any[0].data.contrastRatio}:1 ${n.html.slice(0, 120)}`))).toEqual([]);
  });
}

test('peso: páginas leves, inclusive depois de um ano de dados', async ({ page }) => {
  for (const [s, path, html] of [['normal', '/', 400], ['normal', '/previsoes', 500], ['normal', '/boss/hatebreeder', 100], ['um-ano', '/', 700], ['um-ano', '/previsoes', 500]] as [Scenario, string, number][]) {
    const sizes: Record<string, number> = {}, all: Promise<void>[] = [];
    const on = (r: import('@playwright/test').Response) => { all.push(r.body().then((b) => { const k = r.url().includes('_rsc=') ? 'rsc' : r.request().resourceType(); sizes[k] = (sizes[k] ?? 0) + b.length / 1024; sizes[`${k} n`] = (sizes[`${k} n`] ?? 0) + 1; }, () => {})); };
    page.on('response', on);
    await open(page, s, path);
    await page.waitForLoadState('networkidle');
    await Promise.all(all); page.off('response', on);
    if (process.env.E2E_SIZES) console.log(s, path, JSON.stringify(sizes, (_, v) => (typeof v === 'number' ? Math.round(v) : v)));
    expect(sizes.document, `HTML de ${s}${path} em KB`).toBeLessThan(html);
    expect(sizes.script ?? 0, 'JavaScript em KB').toBeLessThan(900);
    expect(sizes.image ?? 0, 'imagens da primeira tela em KB').toBeLessThan(1000);
  }
});
