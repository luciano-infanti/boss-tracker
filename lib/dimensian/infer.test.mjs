import test from 'node:test';
import assert from 'node:assert/strict';
import { inferKills, killDays, toDays } from './infer.mjs';
import { DAY, HOUR, MIN, dayKey, gameDay, snap } from './time.mjs';

const birth = Date.parse('2026-12-23T13:00:00Z');
const at = (d, h = 9, m = 50) => Date.parse(`2027-01-${String(d).padStart(2, '0')}T00:00:00-03:00`) + h * HOUR + m * MIN;
const days = (r) => r.kills.map((k) => { const [a, b] = killDays(k); return [dayKey(a), dayKey(b), k.lo, k.hi]; });
/** Gera o que a página mostraria, dadas as mortes reais. */
const read = (kills, t) => { const s = snap(t); const n = (w) => kills.filter((k) => k > s - w && k <= s).length; return { t, day: n(DAY), week: n(7 * DAY) }; };

test('o dia de jogo vira às 10h de Brasília', () => {
  assert.equal(dayKey(gameDay(at(10, 9, 59))), '2027-01-09');
  assert.equal(dayKey(gameDay(at(10, 10, 0))), '2027-01-10');
});

test('leituras diárias dão o dia exato', () => {
  const kills = [at(12, 15), at(14, 3)];
  const r = inferKills([10, 11, 12, 13, 14, 15].map((d) => read(kills, at(d))), { birth });
  assert.deepEqual(days(r), [['2027-01-12', '2027-01-12', 1, 1], ['2027-01-13', '2027-01-13', 1, 1]]);
});

test('1 dia perdido: ainda descobre o dia exato', () => {
  const kills = [at(12, 15)]; // a leitura do dia 13 não rodou
  const r = inferKills([10, 11, 12, 14, 15].map((d) => read(kills, at(d))), { birth });
  assert.deepEqual(days(r), [['2027-01-12', '2027-01-12', 1, 1]]);
});

test('vários dias perdidos: tinha 10, agora tem 12, então morreu 2 vezes no intervalo', () => {
  const old = Array.from({ length: 10 }, (_, i) => at(9, 12) + i * 60 * MIN); // todas dentro da janela até o fim
  const kills = [...old, at(11, 20), at(12, 20)];
  const rs = [read(kills, at(10)), read(kills, at(14))]; // rodou dia 10 e depois só dia 14
  assert.deepEqual(rs.map((r) => r.week), [10, 12]);
  assert.deepEqual(days(inferKills(rs, { birth })).at(-1), ['2027-01-10', '2027-01-12', 2, 2]);
});

test('soma de volta o que saiu da última semana: 1 e depois 1 pode ser morte nova', () => {
  const kills = [at(5, 12), at(12, 20)];
  const rs = [6, 7, 8, 9, 10, 11, 14].map((d) => read(kills, at(d)));
  assert.equal(rs.at(-2).week, 1); assert.equal(rs.at(-1).week, 1); // o número não mudou
  assert.deepEqual(days(inferKills(rs, { birth })), [['2027-01-05', '2027-01-05', 1, 1], ['2027-01-11', '2027-01-12', 1, 1]]);
});

test('mais de 7 dias parado: o miolo fica desconhecido, não zero', () => {
  const rs = [read([], at(5)), read([], at(20))];
  const r = inferKills(rs, { birth });
  assert.ok(r.cells.some((c) => c.hi === Infinity));
  const { open, first } = toDays(r, birth, gameDay(at(20)));
  assert.equal(open[gameDay(at(9, 12)) - first], 1);
  assert.equal(open[gameDay(at(17, 12)) - first], 0);
});

test('números contraditórios viram divergência, sem quebrar', () => {
  const r = inferKills([{ t: at(10), day: 0, week: 0 }, { t: at(11), day: 2, week: 1 }], { birth });
  assert.equal(r.divergences.length, 1);
  assert.equal(r.divergences[0].t, snap(at(11)));
});

test('modo reset: a coluna zera em um horário fixo', () => {
  const r = inferKills([{ t: at(10), day: 0, week: 0 }, { t: at(11), day: 1, week: 1 }, { t: at(11, 10, 20), day: 0, week: 1 }], { birth, mode: 'reset', resetUtcHour: 13 });
  assert.equal(r.divergences.length, 0);
  assert.equal(r.kills.length, 1);
});

test('aleatório: a verdade sempre cabe nos limites, com qualquer padrão de falhas', () => {
  let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let run = 0; run < 150; run++) {
    const len = 12 + Math.floor(rnd() * 45), kills = [];
    for (let t = at(1); t < at(1) + len * DAY; t += 30 * MIN) if (rnd() < 0.006) kills.push(t + 7 * MIN);
    const pMiss = rnd() * 0.8, rs = [];
    for (let d = 0; d <= len; d++) { if (rnd() >= pMiss) rs.push(read(kills, at(1) + d * DAY + Math.floor(rnd() * 3) * MIN)); if (rnd() < 0.2) rs.push(read(kills, at(1, 10, 20) + d * DAY)); if (rnd() < 0.1) rs.push(read(kills, at(1, 18, 5) + d * DAY)); }
    if (!rs.length) continue;
    const r = inferKills(rs, { birth });
    assert.deepEqual(r.divergences, []);
    const count = (a, b) => kills.filter((k) => k > a && k <= b).length;
    for (const c of [...r.kills, ...r.cells]) { const n = count(c.from, c.to); assert.ok(n >= c.lo && n <= c.hi, `run ${run}: ${n} fora de [${c.lo}, ${c.hi}]`); }
    for (let i = 1; i < r.cells.length; i++) assert.equal(r.cells[i].from, r.cells[i - 1].to);
    for (let i = 1; i < r.kills.length; i++) assert.ok(r.kills[i].from >= r.kills[i - 1].to);
    if (pMiss < 0.01) assert.equal(r.kills.reduce((s, k) => s + k.lo, 0), count(-Infinity, Math.max(...rs.map((x) => snap(x.t)))));
  }
});
