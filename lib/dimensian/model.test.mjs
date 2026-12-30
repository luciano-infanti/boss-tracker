import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_AGE, emptyCounts, filter, fit, hazard, nextKill, quantileDay } from './model.mjs';
import { buildState, score } from './state.mjs';
import { DAY, HOUR, MIN, snap } from './time.mjs';

const h7 = new Float64Array(MAX_AGE + 1).fill(0.002); for (let a = 5; a <= 9; a++) h7[a] = 0.4; h7[MAX_AGE] = 0.1;
const sum = (x) => x.reduce((a, b) => a + b, 0);

test('com tudo observado a idade é exata', () => {
  const { age } = filter({ startAge: 1, open: [0, 0, 0, 0, 0], spans: [{ a: 2, b: 2, lo: 1, hi: 1 }] }, h7);
  assert.ok(Math.abs(age[3] - 1) < 1e-9);
});

test('morte com data incerta vira uma distribuição de idades, só dentro do trecho', () => {
  const { age } = filter({ startAge: 1, open: [0, 0, 0, 1, 1, 1, 1, 0], spans: [{ a: 3, b: 6, lo: 1, hi: 1 }] }, h7);
  assert.ok(Math.abs(sum(age) - 1) < 1e-9);
  assert.deepEqual([...age].map((p, a) => (p > 1e-9 ? a : 0)).filter(Boolean), [2, 3, 4, 5]);
  assert.ok(age[2] > age[5], 'dias perto do intervalo típico são mais prováveis');
});

test('duas mortes no trecho: usa as duas', () => {
  const c = emptyCounts();
  filter({ startAge: 1, open: new Array(16).fill(1), spans: [{ a: 0, b: 15, lo: 2, hi: 2 }] }, h7, 16, c);
  assert.ok(Math.abs(sum(c.E) - 2) < 0.1);
});

test('dia sem dados não conta como "não morreu"', () => {
  const p = (open) => { const { age } = filter({ startAge: 1, open, spans: [] }, h7); return age[MAX_AGE] + sum(age.slice(1, 5)); };
  assert.ok(p(new Array(12).fill(1)) > 0.5);  // provavelmente morreu e ninguém viu
  assert.ok(p(new Array(12).fill(0)) < 1e-9); // com certeza não morreu
});

test('o ajuste aprende um intervalo diferente do histórico', () => {
  const prior = emptyCounts(); for (let a = 1; a <= 7; a++) prior.N[a] = 20; prior.E[7] = 20;
  const open = new Array(141).fill(0), spans = []; for (let d = 13; d < 141; d += 14) spans.push({ a: d, b: d, lo: 1, hi: 1 });
  const peak = (h) => h.indexOf(Math.max(...h.slice(1, 40)));
  assert.ok(peak(hazard(prior.E, prior.N)) <= 9);
  assert.ok(peak(fit(prior, [{ startAge: 1, open, spans }]).h) >= 13);
});

test('a distribuição da próxima morte soma 1 com o resto', () => {
  const age = new Float64Array(MAX_AGE + 1); age[3] = 1;
  const { pmf, never } = nextKill(age, h7);
  assert.ok(Math.abs(sum(pmf) + never - 1) < 1e-9);
  assert.ok(quantileDay(pmf, 0.5) >= 2 && quantileDay(pmf, 0.5) <= 4);
});

const birth = Date.parse('2026-12-23T13:00:00Z');
const bosses = [{ name: 'Boss A', slug: 'a', kind: 'tempo' }, { name: 'Boss B', slug: 'b', kind: 'tempo' }];
const priors = { 'boss a': { events: 40, E: [0, 0, 0, 0, 5, 20, 10, 5], N: [40, 40, 40, 40, 40, 35, 15, 5] } };
const kills = [birth + 6 * DAY + 5 * HOUR, birth + 12 * DAY + 5 * HOUR, birth + 18 * DAY + 5 * HOUR];
const read = (t) => { const s = snap(t), n = (w) => kills.filter((k) => k > s - w && k <= s).length, v = [n(DAY), n(7 * DAY)]; return { t, b: v[1] ? { a: v } : {} }; };
const at = (d) => birth + d * DAY - 10 * MIN; // 9h50 do dia d

test('estado completo: identifica os dias parados e o que morreu neles', () => {
  const readings = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 15, 16].map((d) => read(at(d)));
  const s = buildState({ readings, bosses, priors, cfg: { birth, mode: 'rolling' }, now: birth + 16 * DAY + HOUR });
  assert.equal(s.gaps.length, 1);
  assert.equal(s.gaps[0].missed, 3);
  assert.deepEqual(s.gaps[0].found, [{ slug: 'a', name: 'Boss A', lo: 1, hi: 1, days: ['2027-01-03', '2027-01-05'] }]);
  assert.equal(s.coverage.find((c) => c.day === '2027-01-04').status, 'estimado');
  assert.equal(s.bosses[1].why, 'sem-historico');
  assert.ok(s.bosses[0].forecast.p80[0] <= s.bosses[0].forecast.p50[0]);
  assert.equal(s.divergences.length, 0);
});

test('Mac parado agora: a previsão continua e os dias aparecem sem leitura', () => {
  const readings = [1, 2, 3, 4, 5, 6, 7, 8].map((d) => read(at(d)));
  const s = buildState({ readings, bosses, priors, cfg: { birth, mode: 'rolling' }, now: birth + 13 * DAY + HOUR });
  assert.equal(s.coverage.at(-3).status, 'sem-leitura');
  assert.ok(s.bosses[0].forecast.today > 0.05);
});

test('placar só usa previsões feitas antes do resultado', () => {
  const readings = Array.from({ length: 20 }, (_, i) => read(at(i + 1)));
  const s = buildState({ readings, bosses, priors, cfg: { birth, mode: 'rolling' }, now: birth + 20 * DAY });
  const r = score([{ day: '2027-01-04', p: { a: 0.6 } }, { day: '2027-01-10', p: { a: 0.5 }, late: true }], s);
  assert.deepEqual([r.days, r.kills, r.top10], [1, 1, 1]);
});
