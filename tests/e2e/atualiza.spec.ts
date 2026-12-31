import { expect, origin, test, view } from './support/test';

// O servidor pode entregar uma cópia vencida a quem chega primeiro. A página precisa buscar a nova sozinha.
for (const path of ['/', '/previsoes']) {
  test(`${path}: a aba aberta na virada do save busca a página nova, e para de tentar`, async ({ page }) => {
    const refreshes: string[] = [];
    page.on('request', (r) => { if (r.headers().rsc === '1' && new URL(r.url()).pathname === path && !Object.keys(r.headers()).some((h) => h.includes('prefetch'))) refreshes.push(r.url()); });
    await page.clock.install({ time: view('normal').now });
    await page.goto(origin('normal') + path);
    await page.clock.runFor(60_000);
    expect(refreshes).toHaveLength(0); // ainda na validade
    await page.clock.runFor(20 * 60_000);
    await expect.poll(() => refreshes.length).toBeGreaterThan(0);
    await page.clock.runFor(60 * 60_000);
    expect(refreshes.length).toBeLessThanOrEqual(3);
  });
}
