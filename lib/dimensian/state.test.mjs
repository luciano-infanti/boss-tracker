// O que o site mostra (buildState) e a previsão (model.mjs), conferidos contra a verdade simulada e contra enumeração.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, MAX_AGE, emptyCounts, filter, fit, hazard, nextKill, quantileDay, shortest } from './model.mjs';
import { buildState, score, viewTime } from './state.mjs';
import { staleAt } from './time.mjs';

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const birth = Date.parse('2026-12-23T13:00:00Z');
const key = (t) => new Date(t - 13 * HOUR).toISOString().slice(0, 10); // dia de jogo, 10h às 10h
const bosses = [{ name: 'Boss A', slug: 'a' }];
const priors = { 'boss a': { events: 40, E: [0, 0, 0, 0, 5, 20, 10, 5], N: [40, 40, 40, 40, 40, 35, 15, 5] } };
const sum = (x) => x.reduce((a, b) => a + b, 0);
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg ?? ''} ${a} != ${b}`);

function rng(seed) {
  let s = seed;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const slot = (t) => { let m = Math.floor(t / MIN); while (m % 30 !== 15) m--; return m * MIN; };
/** Horário de Brasília no dia civil `d` depois do nascimento. */
const at = (d, h = 9, m = 50) => birth + (d * 24 - 10 + h) * HOUR + m * MIN;
const page = (kills, t) => { const s = slot(t), n = (w) => kills.filter((k) => k > s - w && k <= s).length; return { t, b: n(7 * DAY) ? { a: [n(DAY), n(7 * DAY)] } : {} }; };
const raw = (d, day, week) => ({ t: at(d), b: week ? { a: [day, week] } : {} });
const build = (readings, now, extra = {}) => buildState({ readings, bosses, priors, cfg: { birth, mode: 'rolling' }, now, ...extra });
const both = (d) => [at(d), at(d, 10, 20)];
const upTo = (n) => Array.from({ length: n }, (_, i) => i + 1);

function checkForecast(f) {
  for (const p of [f.today, f.next3, ...f.curve]) assert.ok(p >= 0 && p <= 1, `probabilidade ${p}`);
  assert.ok(f.next3 >= f.today - 1e-4);
  const o = (x) => x ?? '9999';
  assert.ok(o(f.p80[0]) <= o(f.p50[0]) && o(f.p50[0]) <= o(f.p50[1]) && o(f.p50[1]) <= o(f.p80[1]), JSON.stringify([f.p50, f.p80]));
}

test('dia "lido" ou "recuperado" bate com a verdade; dia incerto nunca vira zero', () => {
  const r = rng(21);
  for (let run = 0; run < 800; run++) {
    const len = 4 + Math.floor(r() * 26), miss = r() * 0.8, times = [];
    const kills = Array.from({ length: Math.floor(r() * 6) }, () => birth + Math.floor(r() * len) * DAY + (16 + Math.floor(r() * 1408)) * MIN + 30_000).sort((a, b) => a - b);
    for (let d = 1; d <= len; d++) if (r() > miss) times.push(...(r() < 0.6 ? both(d) : [at(d)]));
    const now = birth + len * DAY + (1 + Math.floor(r() * 60)) * HOUR, s = build(times.map((t) => page(kills, t)), now), b = s.bosses[0];
    const seen = times.length ? kills.filter((k) => k <= slot(times.at(-1))) : [];
    assert.equal(s.coverage.length, Math.floor((now - birth) / DAY) + 1);
    for (const c of s.coverage) {
      const real = seen.filter((k) => key(k) === c.day).length;
      const exact = sum(b.kills.filter((k) => k.days[0] === c.day && k.days[1] === c.day).map((k) => k.lo));
      if (['lido', 'recuperado'].includes(c.status)) assert.equal(exact, real, `${c.day} ${c.status}`);
      else assert.ok(exact <= real);
    }
    for (const k of b.kills) assert.ok(seen.filter((x) => key(x) >= k.days[0] && key(x) <= k.days[1]).length >= k.lo);
    checkForecast(b.forecast);
  }
});

test('sem nenhuma leitura: tudo "sem-leitura" e a previsão vem só do histórico', () => {
  const s = build([], birth + 5 * DAY);
  assert.deepEqual([s.lastReading, s.readings, s.gaps, s.divergences], [null, 0, [], []]);
  assert.deepEqual(s.coverage.map((c) => c.status), ['sem-leitura', 'sem-leitura', 'sem-leitura', 'sem-leitura', 'sem-leitura', 'aberto']);
  assert.deepEqual([s.bosses[0].kills, s.bosses[0].last, s.bosses[0].since, s.bosses[0].forecast.level], [[], null, null, 'media']);
  checkForecast(s.bosses[0].forecast);
});

test('agora antes da primeira leitura: leituras do futuro não entram', () => {
  const s = build([raw(8, 1, 1)], at(5));
  assert.deepEqual([s.lastReading, s.readings, s.bosses[0].kills], [null, 0, []]);
});

test('boss que não aparece na leitura conta como zero', () => {
  const s = build(upTo(8).map((d) => ({ t: at(d), b: {} })), at(8));
  assert.deepEqual(s.bosses[0].kills, []);
  assert.ok(s.coverage.slice(0, 8).every((c) => c.status === 'lido'));
});

test('muito tempo depois da última leitura: continua válido e mais incerto', () => {
  const readings = upTo(12).map((d) => page([at(6, 20), at(12, 3)], at(d)));
  const width = (f) => (Date.parse(f.p80[1]) - Date.parse(f.p80[0])) / DAY;
  const near = build(readings, at(13, 12)), far = build(readings, at(400));
  checkForecast(far.bosses[0].forecast);
  assert.ok(width(far.bosses[0].forecast) > width(near.bosses[0].forecast));
  assert.equal(far.bosses[0].since, 388);
  assert.ok(far.coverage.slice(12, -1).every((c) => c.status === 'sem-leitura'));
});

test('morte de hoje: hoje vale 0 e a previsão começa amanhã', () => {
  const s = build([...upTo(12).flatMap(both), at(12, 18, 5)].map((t) => page([at(6, 20), at(12, 12)], t)), at(12, 18, 10)), b = s.bosses[0];
  assert.deepEqual([b.last.days, b.since, b.forecast.today, b.forecast.start], [[s.today, s.today], 0, 0, '2027-01-05']);
  checkForecast(b.forecast);
});

test('parada de 7 dias não perde nada; acima disso o miolo aparece como "sem-dados"', () => {
  const run = (g) => build([...upTo(8), 8 + g].map((d) => page([], at(d))), at(8 + g, 11));
  for (const g of [2, 4, 7]) {
    const s = run(g);
    assert.deepEqual(s.gaps.map((x) => [x.missed, x.lost]), [[g - 1, false]]);
    assert.ok(!s.coverage.some((c) => c.status === 'sem-dados'));
  }
  for (const g of [8, 10, 20]) {
    const s = run(g);
    assert.deepEqual(s.gaps.map((x) => [x.missed, x.lost]), [[g - 1, true]]);
    assert.equal(s.coverage.filter((c) => c.status === 'sem-dados').length, g - 7);
  }
});

test('duas leituras por dia não contam como parada', () => {
  assert.deepEqual(build(upTo(10).flatMap(both).map((t) => page([], t)), at(10, 11)).gaps, []);
});

test('duas paradas: cada uma com as suas mortes', () => {
  const kills = [at(4, 20), at(13, 20), at(14, 20)];
  const s = build([1, 2, 3, 6, 7, 8, 9, 10, 11, 12, 16].map((d) => page(kills, at(d))), at(16, 11));
  assert.deepEqual(s.gaps.map((g) => [g.missed, sum(g.found.map((f) => f.lo)), sum(g.found.map((f) => f.hi))]), [[2, 1, 1], [3, 2, 2]]);
});

test('virada de ano: chaves em ordem e sem repetir', () => {
  const s = build(upTo(12).map((d) => page([at(8, 20), at(9, 20)], at(d))), at(12, 11));
  assert.deepEqual(s.bosses[0].kills.map((k) => k.days[0]), ['2026-12-31', '2027-01-01']);
  assert.deepEqual(s.coverage.map((c) => c.day), [...new Set(s.coverage.map((c) => c.day))].sort());
});

test('leitura contraditória vira divergência com nome e o site continua de pé', () => {
  const s = build([raw(5, 0, 0), raw(6, 0, 3), raw(7, 5, 1), raw(8, 0, 0)], at(8, 11));
  assert.ok(s.divergences.length >= 1);
  assert.deepEqual([s.divergences[0].slug, s.divergences[0].name], ['a', 'Boss A']);
  checkForecast(s.bosses[0].forecast);
});

test('confiança: vale a regularidade medida, e não só o total de mortes', () => {
  const level = (prior, n = 0) => {
    const readings = upTo(40).map((d) => page(Array.from({ length: n }, (_, i) => at(2 + i * 2, 20)), at(d)));
    return build(readings, at(40, 11), { priors: prior ? { 'boss a': { ...priors['boss a'], ...prior } } : {} }).bosses[0].forecast.level;
  };
  assert.equal(level({ events: 40, skill: 0.2 }), 'alta');
  assert.equal(level({ events: 40, skill: 0.08 }), 'media');
  assert.equal(level({ events: 400, skill: 0 }), 'baixa'); // muitas mortes, mas ao acaso
  assert.equal(level({ events: 10, skill: 0.3 }), 'baixa'); // regular, mas com poucas mortes
  assert.equal(level({ events: 10, skill: 0.3 }, 5), 'alta'); // as do Dimensian também contam
  assert.equal(level(null, 5), 'baixa');
  assert.equal(level(null, 16), 'media'); // sem histórico não há regularidade medida
});

test('sem histórico: só prevê a partir de 4 mortes no Dimensian; sem morte nenhuma, nunca foi visto', () => {
  const run = (n) => build(upTo(20).map((d) => page(Array.from({ length: n }, (_, i) => at(2 + i * 4, 20)), at(d))), at(20, 11), { priors: {} }).bosses[0];
  assert.deepEqual([run(0).why, run(3).why, run(4).why], ['nunca-visto', 'sem-historico', undefined]);
  checkForecast(run(4).forecast);
});

test('morte incerta entre ontem e hoje derruba a chance de hoje', () => {
  const run = (kills) => build([...upTo(12).flatMap(both), at(13, 18, 5)].map((t) => page(kills, t)), at(13, 18, 10)).bosses[0];
  const none = run([at(6, 20)]), died = run([at(6, 20), at(12, 20)]);
  assert.deepEqual(died.last.days, ['2027-01-04', '2027-01-05']);
  assert.ok(died.forecast.today < none.forecast.today, `com morte ${died.forecast.today}, sem morte ${none.forecast.today}`);
  assert.ok(died.forecast.today < 0.05);
});

test('leitura em horário fora do padrão: dia com data incerta não é "recuperado"', () => {
  const s = build([page([at(12, 20)], at(13, 18, 5))], at(14, 11));
  assert.deepEqual(s.bosses[0].kills[0].days, ['2027-01-04', '2027-01-05']);
  assert.notEqual(s.coverage.find((c) => c.day === '2027-01-04').status, 'recuperado');
});

test('parada em que talvez tenha morrido não pode dizer que ninguém morreu', () => {
  // 0/2 no dia 7 e 0/1 no dia 10: ou só expirou uma, ou expiraram duas e morreu outra
  const s = build([raw(7, 0, 2), raw(10, 0, 1)], at(10, 11));
  assert.equal(s.gaps.length, 1);
  assert.ok(s.gaps[0].found.length > 0 || Object.keys(s.gaps[0]).some((k) => !['from', 'to', 'missed', 'lost', 'found'].includes(k)), 'nada indica a morte possível');
});

test('parada resolvida (2 mortes) não volta a ficar incerta com leituras novas', () => {
  const rs = [raw(3, 0, 0), raw(6, 0, 2), raw(11, 0, 1)];
  const total = (n) => { const f = build(rs.slice(0, n), rs[n - 1].t + HOUR).gaps[0].found; return [sum(f.map((x) => x.lo)), sum(f.map((x) => x.hi))]; };
  assert.deepEqual(total(2), [2, 2]);
  assert.deepEqual(total(3), [2, 2]);
});

// ---- modelo ----

/** Enumera todos os padrões de morte por dia e devolve a idade final e as contagens esperadas. */
function everyPattern({ open, spans, startAge = 1 }, h) {
  const n = open.length, age = new Float64Array(MAX_AGE + 1), c = emptyCounts();
  const sure = new Set(spans.filter((s) => s.a === s.b).map((s) => s.a)), multi = spans.filter((s) => s.a !== s.b);
  let z = 0;
  for (let mask = 0; mask < 1 << n; mask++) {
    let w = 1, a = startAge; const path = [];
    for (let d = 0; d < n; d++) {
      const k = (mask >> d) & 1;
      if (sure.has(d)) w *= k ? h[a] : 0; else w *= k ? h[a] * open[d] : 1 - h[a];
      path.push([a, k]); a = k ? 1 : a + 1;
    }
    for (const s of multi) { let x = 0; for (let d = s.a; d <= s.b; d++) x += (mask >> d) & 1; w *= x < 1 || x > s.hi ? 0 : x >= s.lo ? 1 : DEFAULTS.extraKill ** (s.lo - x); }
    if (!w) continue;
    z += w; age[a] += w;
    for (const [x, k] of path) { c.N[x] += w; if (k) c.E[x] += w; }
  }
  for (const v of [age, c.E, c.N]) for (let i = 0; i < v.length; i++) v[i] /= z;
  return { age, c, ll: Math.log(z) };
}

test('filtro de idade igual à enumeração de todos os padrões possíveis', () => {
  const r = rng(22);
  for (let run = 0; run < 250; run++) {
    const h = new Float64Array(MAX_AGE + 1).map(() => 0.02 + 0.9 * r()), n = 3 + Math.floor(r() * 8);
    const open = Array.from({ length: n }, () => (r() < 0.4 ? 1 : r() < 0.7 ? 0 : r())), spans = [];
    for (let d = 0; d < n; d++) if (r() < 0.3) {
      const b = Math.min(n - 1, d + Math.floor(r() * 4)), lo = 1 + Math.floor(r() * 2);
      spans.push({ a: d, b, lo, hi: r() < 0.2 ? Infinity : lo + Math.floor(r() * 2) });
      if (b > d) open.fill(1, d, b + 1);
      d = b;
    }
    const seq = { open, spans, startAge: 1 + Math.floor(r() * 3) }, own = emptyCounts(), got = filter(seq, h, n, own), want = everyPattern(seq, h);
    near(got.ll, want.ll);
    for (let a = 1; a < 20; a++) { near(got.age[a], want.age[a]); near(own.E[a], want.c.E[a]); near(own.N[a], want.c.N[a]); }
  }
});

test('trecho incerto seguido de outra morte no último dia dele: as duas datas continuam possíveis', () => {
  const h = new Float64Array(MAX_AGE + 1).fill(0.3), own = emptyCounts();
  filter({ open: [1, 1, 1], spans: [{ a: 0, b: 2, lo: 1, hi: 1 }, { a: 2, b: 2, lo: 1, hi: 1 }] }, h, 3, own);
  assert.ok(own.E[1] + own.E[2] > 0.1, 'a primeira morte nos dias 0 e 1 ficou impossível');
  const { age } = filter({ open: [1, 1, 1], spans: [{ a: 0, b: 1, lo: 1, hi: 1 }, { a: 1, b: 2, lo: 1, hi: 1 }] }, h);
  assert.ok(age[2] > 0.1, 'a segunda morte no dia 1 ficou impossível');
});

test('nextKill: pmf + never = 1, sem NaN, com qualquer curva e idade', () => {
  const r = rng(23);
  for (let run = 0; run < 200; run++) {
    const h = new Float64Array(MAX_AGE + 1).map(() => (r() < 0.2 ? 0 : r() < 0.2 ? 0.97 : r())), age = new Float64Array(MAX_AGE + 1);
    for (let i = 0; i < 4; i++) age[1 + Math.floor(r() * MAX_AGE)] += 0.25;
    for (const open of [0, r(), 1]) {
      const { pmf, never } = nextKill(age, h, open);
      near(sum(pmf) + never, 1);
      assert.ok(pmf.every((p) => p >= 0 && p <= 1) && never >= 0);
      if (open === 0) assert.equal(pmf[0], 0);
    }
  }
});

test('nextKill com idade conhecida é o produto das sobrevivências', () => {
  const h = new Float64Array(MAX_AGE + 1).map((_, a) => (a % 7) / 10), age = new Float64Array(MAX_AGE + 1); age[3] = 1;
  const { pmf } = nextKill(age, h);
  for (let t = 0, alive = 1; t < 60; t++) { near(pmf[t], alive * h[3 + t]); alive *= 1 - h[3 + t]; }
});

test('quanto mais do dia já passou sem morte, menor a chance de hoje', () => {
  const h = new Float64Array(MAX_AGE + 1).fill(0.4), age = new Float64Array(MAX_AGE + 1); age[5] = 1;
  const p = [1, 0.75, 0.5, 0.25, 0].map((o) => nextKill(age, h, o).pmf[0]);
  for (let i = 1; i < p.length; i++) assert.ok(p[i] < p[i - 1]);
});

test('curva de risco: finita e entre os limites com históricos vazios ou extremos', () => {
  const make = (e, n) => { const c = emptyCounts(); c.E.fill(e, 1); c.N.fill(n, 1); return c; };
  for (const c of [make(0, 0), make(1e9, 1e9), make(0, 1e9), make(1e9, 0), make(1e-12, 1e-12)]) {
    const seqs = [{ startAge: 1, open: new Array(30).fill(1), spans: [] }, { startAge: 1, open: new Array(150).fill(0), spans: [{ a: 149, b: 149, lo: 1, hi: 1 }] }];
    for (const h of [hazard(c.E, c.N), fit(c, []).h, fit(c, seqs).h]) for (let a = 1; a <= MAX_AGE; a++) assert.ok(h[a] >= DEFAULTS.floor && h[a] <= 0.97, `h[${a}] = ${h[a]}`);
  }
});

test('observação impossível recomeça o filtro sem NaN', () => {
  const h = new Float64Array(MAX_AGE + 1).fill(0.3), own = emptyCounts(); h[1] = 0;
  const { age } = filter({ startAge: 1, open: [0, 0, 0], spans: [{ a: 0, b: 0, lo: 1, hi: 1 }] }, h, 3, own);
  near(sum(age), 1);
  near(age[3], 1);
  assert.ok([...own.E, ...own.N].every(Number.isFinite));
});

test('data incerta dá previsão mais larga que data exata', () => {
  const { h } = fit({ E: Float64Array.from({ length: MAX_AGE + 1 }, (_, i) => priors['boss a'].E[i - 1] ?? 0), N: Float64Array.from({ length: MAX_AGE + 1 }, (_, i) => priors['boss a'].N[i - 1] ?? 0) }, []);
  const width = (spans, open) => { const { pmf } = nextKill(filter({ startAge: 1, open, spans }, h).age, h); return quantileDay(pmf, 0.9) - quantileDay(pmf, 0.1); };
  const exact = width([{ a: 7, b: 7, lo: 1, hi: 1 }], new Array(10).fill(0));
  const vague = width([{ a: 4, b: 9, lo: 1, hi: 1 }], [0, 0, 0, 0, 1, 1, 1, 1, 1, 1]);
  assert.ok(vague > exact, `${vague} deveria passar de ${exact}`);
});

test('quantil além do horizonte é null', () => {
  assert.equal(quantileDay([0.1, 0.1], 0.5), null);
  assert.equal(quantileDay([0.1, 0.4], 0.5), 1);
  assert.equal(quantileDay([], 0.1), null);
});

test('faixa mais provável: a menor que junta a chance pedida, com o dia mais provável dentro', () => {
  assert.deepEqual(shortest([0.1, 0.1, 0.3, 0.25, 0.1, 0.1], 0.5), [2, 3]);
  assert.deepEqual(shortest([0.6, 0.1, 0.1, 0.1], 0.5), [0, 0]);
  assert.deepEqual(shortest([0.1, 0.1, 0.3, 0.25, 0.1, 0.1], 0.8, [2, 3]), [0, 4]);
  assert.deepEqual(shortest([0.2, 0.1], 0.5), [1, null]); // o resto passa do horizonte
  assert.deepEqual(shortest([0.01, 0.01], 0.5), [null, null]);
});

test('mesma raid: a morte de um vale para a previsão dos dois', () => {
  const pair = [{ name: 'Boss A', slug: 'a', raid: 'r' }, { name: 'Boss B', slug: 'b', raid: 'r' }], both2 = { ...priors, 'boss b': priors['boss a'] };
  const two = (ka, kb) => upTo(14).map((d) => { const t = at(d), a = page(ka, t).b.a, b = page(kb, t).b.a; return { t, b: { ...(a && { a }), ...(b && { b }) } }; });
  const run = (ka, kb, list = pair) => build(two(ka, kb), at(14, 11), { bosses: list, priors: both2 }).bosses.map((b) => b.forecast);
  const [a, b] = run([at(4, 20), at(10, 20)], [at(4, 20)]); // na segunda raid só mataram o A
  assert.deepEqual([a.today, a.p50, a.curve], [b.today, b.p50, b.curve]);
  assert.deepEqual([a.ownKills, b.ownKills], [2, 1]);
  const alone = run([at(4, 20), at(10, 20)], [], [{ name: 'Boss A', slug: 'a' }])[0];
  assert.deepEqual([a.today, a.curve], [alone.today, alone.curve]);
  // uma raid que atravessa o save (A antes, B depois) continua sendo uma só
  const [c] = run([at(4, 20), at(10, 9, 30)], [at(4, 20), at(10, 10, 5)]);
  assert.ok(c.today > 0 && Math.abs(c.today - run([at(4, 20), at(10, 9, 30)], [])[0].today) < 0.02);
});

test('acerto: boss fora da lista não conta e a raid conta uma vez', () => {
  const state = { bosses: [{ slug: 'a', raid: 'r', kills: [{ days: ['2027-01-02', '2027-01-02'] }] }, { slug: 'b', raid: 'r', kills: [{ days: ['2027-01-02', '2027-01-02'] }] }, { slug: 'c', kills: [] }], coverage: [{ day: '2027-01-02', status: 'lido' }] };
  assert.deepEqual(score([{ day: '2027-01-02', p: { a: 0.5, b: 0.5, c: 0, saiu: 0.9 } }], state), { days: 1, kills: 1, top10: 1, top10Rate: 1, brier: 0.125 });
});

test('de manhã: com a leitura das 9h50 a página já mostra o dia que começa às 10h', () => {
  const day = (rs, now) => build(rs, viewTime(rs, now)).today, r = [raw(5, 0, 0)];
  assert.equal(day(r, at(5, 9, 49)), '2026-12-27'); // antes da leitura
  assert.equal(day(r, at(5, 9, 50)), '2026-12-28');
  assert.equal(day(r, at(5, 10, 0)), '2026-12-28');
  assert.equal(day(r, at(5, 10, 1)), '2026-12-28');
  assert.equal(day([raw(4, 0, 0)], at(5, 9, 55)), '2026-12-27'); // o Mac não rodou: o dia só vira às 10h
  assert.equal(day([raw(4, 0, 0)], at(5, 10, 0)), '2026-12-28');
});

test('a página vence no server save e logo depois de cada coleta', () => {
  for (const [h, m, H, M] of [[9, 45, 9, 56], [9, 57, 10, 0], [10, 0, 10, 15], [10, 20, 10, 26], [15, 0, 15, 15], [3, 0, 3, 15]]) assert.equal(staleAt(at(5, h, m)), at(5, H, M), `${h}:${m}`);
});
