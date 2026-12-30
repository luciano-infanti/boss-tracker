import { bosses, countText, deadOn, dm, exact, expect, lastText, list, names, open, percent, saves, SCRIPT, test, view, type Scenario } from './support/test';

const byLast = (s: ReturnType<typeof view>) => [...s.bosses].sort((a, b) => (b.last?.days[1] ?? '').localeCompare(a.last?.days[1] ?? '') || (b.last?.days[0] ?? '').localeCompare(a.last?.days[0] ?? '') || Number(a.why === 'nunca-visto' && !a.last) - Number(b.why === 'nunca-visto' && !b.last) || a.name.localeCompare(b.name));

for (const scenario of ['normal', 'parada', 'atrasada', 'novo', 'um-ano', 'fora-do-ar', 'quebrada'] as Scenario[]) {
  test(`${scenario}: a home mostra os mesmos números do modelo`, async ({ page }) => {
    const s = view(scenario);
    await open(page, scenario, '/');

    const rows = await list(page).locator('a').evaluateAll((as) => as.map((a) => {
      const [, who, count, chance] = [...a.children];
      return [a.getAttribute('href'), who.children[0].textContent, who.children[1].textContent, count.textContent, chance.textContent, a.querySelector('img')!.getAttribute('src')];
    }));
    expect(rows).toHaveLength(85);
    expect(rows).toEqual(byLast(s).map((b) => [`/boss/${b.slug}`, b.name, lastText(b), countText(b), deadOn(b, s.today) ? 'Já morreu' : b.forecast ? `${percent(b.forecast.today)}até o save` : 'Sem previsão', b.image]));

    // mortos hoje e no último dia fechado
    const closed = s.coverage.map((c) => c.day).filter((d) => d < s.today && (s.coverage.find((c) => c.day === d)!.status !== 'sem-leitura' || s.bosses.some((b) => deadOn(b, d)))).at(-1);
    const saveOf = (t: number) => new Date(t - 13 * 36e5 - 1).toISOString().slice(0, 10); // dia de jogo de um instante
    const readToday = saveOf(s.lastReading!) >= s.today, now = `Mortos desde o server save de ${dm(s.today)}, 10h`;
    await expect(page.getByRole('heading', { name: now, exact: true })).toHaveCount(readToday ? 1 : 0);
    for (const [title, day] of [...(readToday ? [[now, s.today]] : []), ...(closed ? [[`Mortos de ${saves(closed)}`, closed]] : [])]) {
      const section = page.locator('section', { has: page.getByRole('heading', { name: title, exact: true }) });
      const dead = s.bosses.filter((b) => deadOn(b, day)).map((b) => b.name);
      expect(await section.getByRole('link').allTextContents()).toEqual(dead);
      if (!dead.length) await expect(section).toContainText('Nenhuma morte confirmada.');
      const maybe = s.bosses.filter((b) => !deadOn(b, day) && b.kills.some((k) => k.days[0] <= day && day <= k.days[1])).map((b) => b.name);
      if (maybe.length) await expect(section).toContainText(`Podem ter morrido nesse dia, sem data exata: ${maybe.join(', ')}.`);
      else await expect(section).not.toContainText('sem data exata');
    }

    // coleta
    const days = s.coverage.slice(-30), health = page.locator('section', { has: page.getByRole('heading', { name: `Coleta nos últimos ${days.length} dias` }) });
    await expect(health.locator('ol > li')).toHaveCount(days.length);
    const label = { lido: 'lido', recuperado: 'recuperado depois, com dia exato', estimado: 'recuperado depois, com dia aproximado', 'sem-dados': 'sem dados', 'sem-leitura': 'esperando leitura', aberto: 'em andamento' };
    expect(await health.locator('ol > li').evaluateAll((x) => x.map((e) => e.getAttribute('aria-label')))).toEqual(days.map((d) => `${dm(d.day)}: ${label[d.status]}`));
    for (const status of new Set(days.map((d) => d.status))) await expect(health.locator('ul')).toContainText(`${label[status]}: ${days.filter((d) => d.status === status).length}`);
  });
}

test('morto hoje: todas as partes da home concordam', async ({ page }) => {
  const s = view('normal');
  for (const slug of [SCRIPT.today, SCRIPT.todayTwice, SCRIPT.todayNew]) expect(deadOn(s.bosses.find((b) => b.slug === slug)!, s.today), slug).toBe(true);
  await open(page, 'normal', '/');
  const dead = s.bosses.filter((b) => deadOn(b, s.today)).map((b) => b.name).sort();
  expect((await list(page).locator('a', { hasText: /Já morreu$/ }).locator('span.truncate').allTextContents()).sort()).toEqual(dead);
  await expect(list(page).locator(`a[href="/boss/${SCRIPT.todayTwice}"]`)).toContainText('(2x)');
});

test('filtros: contagens batem com a lista', async ({ page }) => {
  const s = view('normal'), dead = s.bosses.filter((b) => b.last).length, rare = s.bosses.filter((b) => !b.last && b.why === 'nunca-visto').length;
  expect(rare).toBeGreaterThan(0);
  await open(page, 'normal', '/');
  const group = page.getByRole('group', { name: 'Filtrar bosses' });
  for (const [name, n, text] of [[`Já morreram (${dead})`, dead, 'Última morte'], [`Ainda não (${85 - dead - rare})`, 85 - dead - rare, 'Ainda não morreu'], [`Nunca vistos (${rare})`, rare, 'Nunca visto no RubinOT'], ['Todos (85)', 85, '']] as const) {
    await group.getByRole('button', { name }).click();
    await expect(group.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
    await expect(group.locator('[aria-pressed=true]')).toHaveCount(1);
    await expect(list(page).getByRole('link')).toHaveCount(n);
    await expect(list(page).getByRole('link').filter({ hasText: text })).toHaveCount(n);
  }
});

test('busca: maiúsculas, acento, apóstrofo e sem resultado', async ({ page }) => {
  await open(page, 'normal', '/');
  const search = page.getByRole('searchbox', { name: 'Buscar boss' });
  for (const [q, want] of [["Gaz'haragoth", "Gaz'haragoth"], ['gazharagoth', "Gaz'haragoth"], ['GAZ’HARA', "Gaz'haragoth"], ['  yétí ', 'Yeti'], ['Mr. Pun', 'Mr. Punish'], ['hátêbrêedér', 'Hatebreeder']]) {
    await search.fill(q);
    await expect(list(page).getByRole('link'), q).toHaveCount(1);
    expect(await names(page)).toEqual([want]);
  }
  await search.fill('the');
  await expect(list(page).getByRole('link')).toHaveCount(bosses.filter((b) => b.name.toLowerCase().includes('the')).length);
  await search.fill('zzz');
  await expect(list(page)).toHaveText('Nenhum boss encontrado.');
  await search.fill('');
  await expect(list(page).getByRole('link')).toHaveCount(85);
});

test('busca e filtro funcionam juntos', async ({ page }) => {
  await open(page, 'normal', '/');
  await page.getByRole('button', { name: /^Já morreram/ }).click();
  await page.getByRole('searchbox').fill('yeti'); // nunca morreu
  await expect(list(page)).toHaveText('Nenhum boss encontrado.');
  await page.getByRole('button', { name: /^Ainda não/ }).click();
  expect(await names(page)).toEqual(['Yeti']);
});

test('parada de 3 dias: o aviso diz quantos dias e o que morreu, sem inventar data', async ({ page }) => {
  const s = view('parada'), gap = s.gaps.at(-1)!;
  expect(gap.missed).toBe(3);
  await open(page, 'parada', '/');
  const notice = page.locator('section', { hasText: 'A coleta ficou 3 dias parada' });
  await expect(notice).toBeVisible();
  for (const f of gap.found) {
    const group = notice.locator('dl > div').filter({ has: page.locator('dt', { hasText: new RegExp(`^${f.days[0] === f.days[1] ? dm(f.days[0]) : `entre ${dm(f.days[0])} e ${dm(f.days[1])}`}`) }) });
    await expect(group.filter({ hasText: f.name }).first()).toBeVisible();
  }
  const boss = s.bosses.find((b) => b.slug === SCRIPT.inGap)!;
  expect(exact(boss.last!)).toBe(false);
  await expect(page.locator('main').getByRole('alert')).toHaveCount(0);
});

test('atrasada: as mortes confirmadas mais recentes aparecem no topo', async ({ page }) => {
  const s = view('atrasada'), dead = s.bosses.filter((b) => deadOn(b, s.bosses.map((x) => x.last?.days[1] ?? '').sort().at(-1)!));
  expect(dead.length).toBeGreaterThan(0);
  await open(page, 'atrasada', '/');
  const top = page.locator('main section').filter({ hasText: /^Mortos/ });
  for (const b of dead) await expect(top.getByRole('link', { name: b.name })).toBeVisible();
});

test('coleta atrasada: alerta nas duas páginas', async ({ page }) => {
  for (const path of ['/', '/previsoes']) {
    await open(page, 'atrasada', path);
    await expect(page.locator('main').getByRole('alert')).toContainText('A coleta não roda há mais de um dia');
  }
  await open(page, 'normal', '/');
  await expect(page.locator('main').getByRole('alert')).toHaveCount(0);
});

for (const scenario of ['parada', 'novo', 'atrasada'] as Scenario[]) {
  test(`${scenario}: data incerta nunca aparece como confirmada`, async ({ page }) => {
    const s = view(scenario), unsure = s.bosses.filter((b) => b.last && !exact(b.last));
    if (scenario !== 'atrasada') expect(unsure.length).toBeGreaterThan(3);
    await open(page, scenario, '/');
    for (const b of unsure) {
      const row = list(page).locator(`a[href="/boss/${b.slug}"]`);
      await expect(row).toContainText('Última morte: entre ');
      if (!deadOn(b, s.today)) await expect(row).not.toContainText('Já morreu');
    }
  });
}
