import { expect, open, origin, regenerate, source, test, view } from './support/test';

test('fonte fora do ar ou com JSON quebrado: usa a leitura que vai junto com o site', async ({ page }) => {
  for (const s of ['fora-do-ar', 'quebrada'] as const) {
    await regenerate(s, '/');
    await open(page, s, '/');
    await expect(page.locator('main header p')).toContainText(new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(view(s).lastReading!).replace(',', ' às'));
  }
});

test('fonte sem os campos esperados: quem visita continua vendo a última página boa', async ({ page }) => {
  for (const p of ['/', '/previsoes', '/boss/yeti']) expect((await page.goto(origin('incompleta') + p))!.status(), p).toBe(200);
});

test('queda passageira da fonte não troca os dados novos pela semente antiga', async ({ page }) => {
  await open(page, 'oscila', '/');
  const before = await page.locator('main header p').textContent();
  await source('oscila', 'down');
  await regenerate('oscila', '/');
  await source('oscila', 'up');
  await page.reload();
  await expect(page.locator('main header p')).toHaveText(before!);
});
