import type { Request } from '@playwright/test';
import { expect, origin, test, view } from './support/test';

// O servidor pode entregar uma cópia vencida a quem chega primeiro. A página precisa buscar a nova sozinha.
for (const path of ['/', '/previsoes']) {
  test(`${path}: a aba aberta na virada do save busca a página nova, e para de tentar`, async ({ page }) => {
    const refreshes: Request[] = [];
    let answered = 0;
    page.on('request', (r) => { if (r.headers().rsc === '1' && new URL(r.url()).pathname === path && !Object.keys(r.headers()).some((h) => h.includes('prefetch'))) refreshes.push(r); });
    page.on('response', (r) => { if (refreshes.includes(r.request())) answered++; });
    await page.clock.install({ time: view('normal').now });
    await page.goto(origin('normal') + path);
    await page.clock.runFor(60_000);
    expect(refreshes).toHaveLength(0); // ainda na validade
    await page.clock.runFor(13 * 60_000);
    // Cada tentativa pode virar mais de um pedido (o próprio Next repete), então contamos tentativas, não pedidos.
    // Elas saem a cada 2,5 s: avançando de 2 em 2 s e esperando as respostas, cada uma cai num passo só.
    let attempts = 0;
    for (let i = 0, seen = 0; i < 180; i++) {
      await page.clock.runFor(2000);
      if (refreshes.length === seen) continue;
      attempts++;
      while (seen !== refreshes.length || answered !== seen) { seen = refreshes.length; await page.waitForTimeout(300); }
    }
    expect(attempts).toBeGreaterThan(0);
    expect(attempts).toBeLessThanOrEqual(3);
    const total = refreshes.length;
    await page.clock.runFor(60 * 60_000);
    await page.waitForTimeout(300);
    expect(refreshes).toHaveLength(total); // parou de vez
  });
}
