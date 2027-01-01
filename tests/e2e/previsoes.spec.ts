import { deadOn, dm, expect, list, names, open, percent, plus, SCRIPT, test, view, type Scenario } from './support/test';

const LEVEL = { baixa: 'Confiança baixa', media: 'Confiança média', alta: 'Confiança alta' }, RANK = ['baixa', 'media', 'alta'];

for (const scenario of ['normal', 'parada', 'atrasada', 'novo', 'um-ano', 'fora-do-ar', 'quebrada'] as Scenario[]) {
  test(`${scenario}: as previsões mostram os mesmos números do modelo`, async ({ page }) => {
    const s = view(scenario), withForecast = s.bosses.filter((b) => b.forecast);
    expect(withForecast.length).toBeGreaterThanOrEqual(61);
    await open(page, scenario, '/previsoes');
    const got = await list(page).locator('a').evaluateAll((as) => Object.fromEntries(as.map((a) => {
      const [, who, strip, chance, next3] = [...a.children];
      return [a.getAttribute('href')!.slice(6), [who.children[1].textContent, strip.getAttribute('aria-label'), strip.children.length, chance.textContent, next3.textContent]];
    })));
    expect(got).toEqual(Object.fromEntries(withForecast.map((b) => {
      const f = b.forecast!, dead = deadOn(b, s.today);
      const days = Array.from({ length: 14 }, (_, i) => percent((f.start > s.today ? [0, ...f.curve] : f.curve)[i]));
      return [b.slug, [LEVEL[f.level], `Chance por dia, de ${dm(s.today)} a ${dm(plus(s.today, 13))}: ${days.join(', ')}`, 14, dead ? 'Já morreu' : percent(f.today), percent(f.next3)]];
    })));

    const accuracy = page.locator('section', { has: page.getByRole('heading', { name: 'Sobre as previsões' }) });
    await expect(accuracy).toContainText(s.score.kills >= 20 ? `incluíram ${percent(s.score.top10Rate!)} das ${s.score.kills} mortes, em ${s.score.days} dias` : `depois de 20 mortes previstas (${s.score.kills} até agora)`);

    const none = page.locator('details');
    await none.locator('summary').click();
    expect((await none.getByRole('link').allTextContents()).sort()).toEqual(s.bosses.filter((b) => !b.forecast).map((b) => b.name).sort());
  });
}

test('o placar de acerto aparece com dados suficientes', async ({ page }) => {
  expect(view('normal').score.kills).toBeGreaterThanOrEqual(20);
  await open(page, 'normal', '/previsoes');
  await expect(page.getByText(/Os 10 mais prováveis de cada dia incluíram \d+% das \d+ mortes/)).toBeVisible();
});

test('ordenação: hoje, 3 dias e confiança', async ({ page }) => {
  const s = view('normal'), get = new Map(s.bosses.map((b) => [b.name, b]));
  await open(page, 'normal', '/previsoes');
  const group = page.getByRole('group', { name: 'Ordenar previsões' });
  const desc = (xs: number[]) => expect(xs).toEqual([...xs].sort((a, b) => b - a));
  const order = async (button: string) => {
    await group.getByRole('button', { name: button }).click();
    await expect(group.getByRole('button', { name: button })).toHaveAttribute('aria-pressed', 'true');
    return (await names(page)).map((n) => get.get(n!)!);
  };
  const today = await order('Até o save');
  desc(today.map((b) => (deadOn(b, s.today) ? -1 : b.forecast!.today))); // mortos hoje ficam no fim
  desc((await order('3 dias')).map((b) => b.forecast!.next3));
  desc((await order('Confiança')).map((b) => RANK.indexOf(b.forecast!.level)));
  expect((await order('Até o save')).map((b) => b.slug)).toEqual(today.map((b) => b.slug));
});

test('busca nas previsões mantém a ordem escolhida', async ({ page }) => {
  await open(page, 'normal', '/previsoes');
  await page.getByRole('button', { name: '3 dias' }).click();
  const all = await names(page);
  await page.getByRole('searchbox', { name: 'Buscar boss' }).fill('THE');
  expect(await names(page)).toEqual(all.filter((n) => n!.toLowerCase().includes('the')));
  await page.getByRole('searchbox').fill('mr punish');
  await expect(list(page)).toHaveText('Nenhum boss encontrado');
  await page.getByRole('searchbox').fill('mr. pun');
  expect(await names(page)).toEqual(['Mr. Punish']);
  await page.getByRole('searchbox').fill('nada disso');
  await expect(list(page)).toHaveText('Nenhum boss encontrado');
});

test('morto hoje: a faixa começa zerada e o texto diz "Já morreu"', async ({ page }) => {
  await open(page, 'normal', '/previsoes');
  const row = list(page).locator(`a[href="/boss/${SCRIPT.today}"]`);
  await expect(row).toContainText('Já morreu');
  await expect(row.getByRole('img', { name: /^Chance por dia/ })).toHaveAttribute('aria-label', /: 0%, /);
});
