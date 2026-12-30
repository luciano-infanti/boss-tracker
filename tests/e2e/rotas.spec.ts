import { expect, fresh, list, names, open, origin, SCRIPT, test } from './support/test';

test('endereços antigos levam ao lugar certo', async ({ request }) => {
  for (const [from, to, status] of [['/dimensian', '/', 308], [`/dimensian/${SCRIPT.today}`, `/boss/${SCRIPT.today}`, 308], ['/world/Auroria', '/', 307], ['/stats', '/', 307], ['/most-wanted', '/', 307], ['/never-killed', '/', 307], ['/about', '/', 307], ['/feedback', '/', 307], ['/admin', '/', 307], ['/admin/login', '/', 307]] as const) {
    const r = await request.get(origin('normal') + from, { maxRedirects: 0 });
    expect([r.status(), new URL(r.headers().location, origin('normal')).pathname], from).toEqual([status, to]);
    expect((await request.get(origin('normal') + from)).status(), from).toBe(200);
  }
});

test('boss ou página que não existe: 404 em português', async ({ page }) => {
  for (const path of ['/boss/nao-existe', '/boss/Hatebreeder', '/nada', '/dimensian/nao-existe']) {
    const r = await page.goto(origin('normal') + path);
    expect(r!.status(), path).toBe(404);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Página não encontrada');
  }
  await page.getByRole('link', { name: 'Ver todos os bosses' }).click();
  await expect(page).toHaveURL(`${origin('normal')}/`);
});

test('menu, link do boss, voltar do site e voltar do navegador', async ({ page }) => {
  await fresh('normal', `/boss/${SCRIPT.today}`);
  await open(page, 'normal', '/');
  const nav = page.getByRole('navigation', { name: 'Principal' });
  await expect(nav.getByRole('link', { name: 'Bosses' })).toHaveAttribute('aria-current', 'page');
  await nav.getByRole('link', { name: 'Previsões' }).click();
  await expect(page).toHaveURL(/\/previsoes$/);
  await expect(page).toHaveTitle('Previsões | Dimensian');
  await expect(nav.locator('[aria-current=page]')).toHaveText('Previsões');
  await list(page).locator(`a[href="/boss/${SCRIPT.today}"]`).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hatebreeder');
  await expect(page.locator('main header p')).toContainText('desde o último server save'); // dados do cenário também na navegação sem recarregar
  await expect(nav.locator('[aria-current=page]')).toHaveText('Bosses');
  await page.goBack();
  await expect(page).toHaveURL(/\/previsoes$/);
  await page.goForward();
  await page.locator('main').getByRole('link', { name: 'Bosses', exact: true }).click();
  await expect(page).toHaveURL(`${origin('normal')}/`);
  await expect(page).toHaveTitle('Bosses do Dimensian');
  expect(await names(page)).toHaveLength(85);
});

// MELHORIA components/BossList.tsx: a busca e o filtro somem ao voltar da página do boss
test('voltar mantém a busca e o filtro', async ({ page }) => {
  await open(page, 'normal', '/');
  await page.getByRole('searchbox').fill('hate');
  await list(page).getByRole('link').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hatebreeder');
  await page.goBack();
  await expect(page.getByRole('searchbox')).toHaveValue('hate');
});
