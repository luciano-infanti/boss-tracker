import { dataLine, deadOn, dm, expect, lastText, list, names, open, percent, plus, rangeText, SCRIPT, test, view, type Scenario } from './support/test';

const LEVEL = { baixa: 'Confiança baixa', media: 'Confiança média', alta: 'Confiança alta' }, RANK = ['baixa', 'media', 'alta'];

for (const scenario of ['normal', 'parada', 'atrasada', 'novo', 'um-ano', 'fora-do-ar', 'quebrada'] as Scenario[]) {
  test(`${scenario}: as previsões mostram os mesmos números do modelo`, async ({ page }) => {
    const s = view(scenario), withForecast = s.bosses.filter((b) => b.forecast);
    expect(withForecast.length).toBeGreaterThanOrEqual(61);
    await open(page, scenario, '/previsoes');
    const got = await list(page).locator('a').evaluateAll((as) => Object.fromEntries(as.map((a) => {
      const [, who, strip, chance] = [...a.children];
      return [a.getAttribute('href')!.slice(6), [who.children[1].textContent, who.children[2].textContent, who.children[3].textContent, strip.children[0].getAttribute('aria-label'), strip.children[1].textContent, chance.textContent, strip.children[0].children.length, who.children[4]?.textContent ?? '']];
    })));
    expect(got).toEqual(Object.fromEntries(withForecast.map((b) => {
      const f = b.forecast!, dead = deadOn(b, s.today);
      const raid = s.bosses.filter((x) => x.raid && x.raid === b.raid && x !== b).map((x) => x.name);
      const days = Array.from({ length: 14 }, (_, i) => percent((f.start > s.today ? [0, ...f.curve] : f.curve)[i]));
      return [b.slug, [lastText(b), LEVEL[f.level], dataLine(f), `Chance por dia, de ${dm(s.today)} a ${dm(plus(s.today, 13))}: ${days.join(', ')}`, `Mais provável: ${rangeText(f.p50)}`, `${dead ? 'Já morreu' : percent(f.today)}3 dias: ${percent(f.next3)}`, 14, raid.length ? `Mesma raid: ${raid.join(', ')}` : '']];
    })));

    const accuracy = page.locator('section', { has: page.getByRole('heading', { name: 'Acerto' }) });
    await expect(accuracy).toContainText(s.score.kills >= 20 ? `incluíram ${percent(s.score.top10Rate!)} das ${s.score.kills} mortes, em ${s.score.days} dias` : `Ainda há poucas mortes para medir: ${s.score.kills} de 20.`);

    const none = page.locator('section', { has: page.getByRole('heading', { name: 'Sem previsão' }) });
    expect((await none.getByRole('link').allTextContents()).sort()).toEqual(s.bosses.filter((b) => !b.forecast).map((b) => b.name).sort());
  });
}

test('o placar de acerto aparece com dados suficientes', async ({ page }) => {
  expect(view('normal').score.kills).toBeGreaterThanOrEqual(20);
  await open(page, 'normal', '/previsoes');
  await expect(page.getByText(/Os 10 bosses mais prováveis de cada dia incluíram \d+% das \d+ mortes/)).toBeVisible();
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
  await expect(list(page)).toHaveText('Nenhum boss encontrado.');
  await page.getByRole('searchbox').fill('mr. pun');
  expect(await names(page)).toEqual(['Mr. Punish']);
  await page.getByRole('searchbox').fill('nada disso');
  await expect(list(page)).toHaveText('Nenhum boss encontrado.');
});

test('morto hoje: a faixa começa zerada e o texto diz "Já morreu"', async ({ page }) => {
  await open(page, 'normal', '/previsoes');
  const row = list(page).locator(`a[href="/boss/${SCRIPT.today}"]`);
  await expect(row).toContainText('Já morreu');
  await expect(row.getByRole('img', { name: /^Chance por dia/ })).toHaveAttribute('aria-label', /: 0%, /);
});
