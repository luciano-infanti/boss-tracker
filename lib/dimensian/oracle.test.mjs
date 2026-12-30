// Confere inferKills contra dois cálculos independentes: enumeração de todas as soluções (casos pequenos)
// e Bellman-Ford no grafo inteiro, sem dividir em janelas (casos longos). Nada aqui usa time.mjs de propósito.
import test from 'node:test';
import assert from 'node:assert/strict';
import { inferKills, killDays } from './infer.mjs';

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const BIRTH = Date.parse('2026-12-23T13:00:00Z');
const iso = (t) => new Date(t).toISOString().slice(0, 16);
/** Dia de jogo pela definição: 10h às 10h de Brasília (UTC-3). */
const day = (t) => new Date(t - 13 * HOUR).toISOString().slice(0, 10);
const dayOfIndex = (d) => new Date(d * DAY).toISOString().slice(0, 10);

function rng(seed) {
  let s = seed;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** Última atualização da página (minutos 15 e 45) até `t`, contada minuto a minuto. */
function slot(t) { let m = Math.floor(t / MIN); while (m % 30 !== 15) m--; return m * MIN; }
/** O que a página mostraria em `t`. */
function page(kills, t, noDay = false) {
  const s = slot(t), n = (w) => kills.filter((k) => k > s - w && k <= s).length;
  return { t, day: noDay ? null : n(DAY), week: n(7 * DAY) };
}
/** Leitura no dia civil `d` depois do nascimento, na hora UTC `h` (12h50 = 9h50 de Brasília). */
const when = (d, h = 12 + 5 / 6, birth = BIRTH) => birth - 13 * HOUR + d * DAY + Math.round(h * 60) * MIN;
const randomKills = (r, len, n, birth = BIRTH) => Array.from({ length: n }, () => birth + Math.floor(r() * len * 1440) * MIN + 30_000).sort((a, b) => a - b);
/** Uma leitura por bloco de 30 min, em ordem. */
const perSlot = (rs) => [...new Map([...rs].sort((a, b) => a.t - b.t).map((r) => [slot(r.t), r])).values()];

function constraints(rs, birth) {
  return rs.filter((r) => slot(r.t) > birth).flatMap((r) => {
    const s = slot(r.t), c = [[Math.max(birth, s - 7 * DAY), s, r.week]];
    if (r.day !== null) c.push([Math.max(birth, s - DAY), s, r.day]);
    return c;
  });
}
const cutsOf = (cons, birth) => [...new Set([birth, ...cons.flatMap(([a, b]) => [a, b])])].sort((a, b) => a - b);

/** Todas as distribuições inteiras de mortes que explicam as leituras. */
function enumerate(rs, birth = BIRTH) {
  const raw = constraints(rs, birth), cuts = cutsOf(raw, birth), m = cuts.length - 1;
  const cons = raw.map(([a, b, v]) => ({ i: cuts.indexOf(a), j: cuts.indexOf(b), v }));
  const blind = Array.from({ length: m }, (_, k) => !cons.some((c) => c.i <= k && k < c.j));
  const x = new Array(m).fill(0), sols = [];
  const sum = (from, to, v = x) => { let s = 0; for (let k = from; k < to; k++) s += v[k]; return s; };
  (function place(k) {
    if (k === m) { sols.push([...x]); return; }
    if (blind[k]) { x[k] = 0; place(k + 1); return; }
    const cap = Math.min(...cons.filter((c) => c.i <= k && k < c.j).map((c) => c.v - sum(c.i, k)));
    for (let v = 0; v <= cap; v++) {
      x[k] = v;
      if (cons.every((c) => c.j !== k + 1 || sum(c.i, c.j) === c.v)) place(k + 1);
    }
    x[k] = 0;
  })(0);
  const range = (a, b) => {
    const i = cuts.indexOf(a), j = cuts.indexOf(b), all = sols.map((s) => sum(i, j, s));
    return [Math.min(...all), blind.slice(i, j).some(Boolean) ? Infinity : Math.max(...all)];
  };
  return { cuts, sols, range };
}

/** Limites exatos com todas as leituras de uma vez. */
function wholeGraph(rs, birth = BIRTH) {
  const cons = constraints(rs, birth), cuts = cutsOf(cons, birth), at = new Map(cuts.map((c, i) => [c, i]));
  const edges = cons.flatMap(([a, b, v]) => [[at.get(a), at.get(b), v], [at.get(b), at.get(a), -v]]);
  for (let i = 1; i < cuts.length; i++) edges.push([i, i - 1, 0]);
  const memo = new Map();
  const dist = (i) => {
    if (memo.has(i)) return memo.get(i);
    const d = new Array(cuts.length).fill(Infinity); d[i] = 0;
    for (let moved = true; moved;) { moved = false; for (const [a, b, w] of edges) if (d[a] + w < d[b]) { d[b] = d[a] + w; moved = true; } }
    memo.set(i, d); return d;
  };
  return { cuts, range: (a, b) => { const i = at.get(a), j = at.get(b); return [0 - dist(j)[i], dist(i)[j]]; } };
}
/** Trechos entre as mortes listadas em que uma morte é certa e mesmo assim não aparece. */
function missing(out, truth) {
  const lost = [], end = truth.cuts.at(-1);
  let p = truth.cuts[0];
  for (const k of [...out.kills, { from: end, to: end }]) {
    if (k.from > p && truth.range(p, k.from)[0] > 0) lost.push(`${iso(p)} a ${iso(k.from)}`);
    p = k.to;
  }
  return lost;
}

const describe = (rs, kills) => `leituras ${rs.map((r) => `${iso(r.t)}=${r.day}/${r.week}`).join(' ')}; mortes ${kills.map(iso).join(' ')}`;

function checkExact(rs, kills, birth = BIRTH) {
  const truth = enumerate(perSlot(rs), birth), out = inferKills(rs, { birth }), msg = describe(rs, kills);
  assert.deepEqual(out.divergences, [], msg);
  for (const c of [...out.cells, ...out.kills]) {
    const n = kills.filter((k) => k > c.from && k <= c.to).length;
    assert.ok(n >= c.lo && n <= c.hi, `verdade ${n} fora de [${c.lo}, ${c.hi}]; ${msg}`);
    assert.deepEqual([c.lo, c.hi], truth.range(c.from, c.to), `${iso(c.from)} a ${iso(c.to)}; ${msg}`);
  }
  for (const k of out.kills) { // nenhum pedaço menor já garante a morte
    const i = truth.cuts.indexOf(k.from), j = truth.cuts.indexOf(k.to);
    if (j - i > 1) for (const [a, b] of [[i + 1, j], [i, j - 1]]) assert.equal(truth.range(truth.cuts[a], truth.cuts[b])[0], 0, msg);
  }
  assert.deepEqual(missing(out, truth), [], msg);
}

test('oráculo: horários normais com dias perdidos, limites exatos', () => {
  const r = rng(11);
  for (let run = 0; run < 2500; run++) {
    const len = 3 + Math.floor(r() * 12), kills = randomKills(r, len, Math.floor(r() * 5)), miss = r() * 0.8, rs = [];
    for (let d = 1; d <= len; d++) if (r() > miss) { rs.push(page(kills, when(d))); if (r() < 0.6) rs.push(page(kills, when(d, 13 + 1 / 3))); }
    checkExact(rs, kills);
  }
});

test('oráculo: leituras em horários quaisquer e fora de ordem', () => {
  const r = rng(12);
  for (let run = 0; run < 2000; run++) {
    const len = 2 + Math.floor(r() * 10), kills = randomKills(r, len, Math.floor(r() * 5));
    const rs = Array.from({ length: 1 + Math.floor(r() * 4) }, () => page(kills, when(1 + Math.floor(r() * len), r() * 24)));
    checkExact([...new Map(rs.map((x) => [slot(x.t), x])).values()].sort(() => r() - 0.5), kills);
  }
});

test('oráculo: "Last Day" não anotado (null) não vira zero', () => {
  const r = rng(13);
  for (let run = 0; run < 1500; run++) {
    const len = 3 + Math.floor(r() * 10), kills = randomKills(r, len, Math.floor(r() * 5)), rs = [];
    for (let d = 1; d <= len; d++) if (r() < 0.5) rs.push(page(kills, when(d), r() < 0.5));
    checkExact(rs, kills);
  }
  const one = inferKills([{ t: when(9), day: null, week: 1 }], { birth: BIRTH });
  assert.deepEqual(one.kills.map((k) => [(k.to - k.from) / DAY, k.lo, k.hi]), [[7, 1, 1]]);
});

test('oráculo: dias com várias mortes', () => {
  const r = rng(14);
  for (let run = 0; run < 400; run++) {
    const len = 4 + Math.floor(r() * 5), burst = 1 + Math.floor(r() * (len - 1));
    const kills = [...randomKills(r, len, 1), ...Array.from({ length: 2 + Math.floor(r() * 4) }, () => BIRTH + burst * DAY + Math.floor(r() * 1400) * MIN + 30_000)].sort((a, b) => a - b);
    const rs = []; for (let d = 1; d <= len + 1; d++) if (r() < 0.6) rs.push(page(kills, when(d)));
    checkExact(rs, kills);
  }
});

test('oráculo: contradição é apontada quando não existe solução, e só nesse caso', () => {
  const r = rng(15);
  let bad = 0, good = 0;
  for (let run = 0; run < 2500; run++) {
    const len = 3 + Math.floor(r() * 9), kills = randomKills(r, len, Math.floor(r() * 4)), rs = [];
    for (let d = 1; d <= len; d++) if (r() < 0.5) {
      const x = page(kills, when(d));
      if (r() < 0.25) x.week = Math.max(0, x.week + (r() < 0.5 ? 1 : -1));
      if (r() < 0.1) x.day += 1 + Math.floor(r() * 3);
      rs.push(x);
    }
    const impossible = enumerate(rs).sols.length === 0, out = inferKills(rs, { birth: BIRTH });
    assert.equal(out.divergences.length > 0, impossible, describe(rs, kills));
    for (const d of out.divergences) assert.ok(d.by >= 1 && rs.some((x) => slot(x.t) === d.t));
    for (const c of [...out.kills, ...out.cells]) assert.ok(c.lo >= 0 && c.lo <= c.hi, 'limites invertidos');
    if (impossible) bad++; else good++;
  }
  assert.ok(bad > 200 && good > 200, `amostra desequilibrada: ${bad}/${good}`);
});

test('contradição absurda (0 para 5000 e de volta) não trava', () => {
  const rs = [[1, 0, 0], [2, 0, 5000], [3, 5000, 0], [4, 0, 0]].map(([d, a, b]) => ({ t: when(d), day: a, week: b }));
  assert.ok(inferKills(rs, { birth: BIRTH }).divergences.length >= 1);
});

test('regra do dono: com histórico completo e até 6 dias perdidos, a quantidade é exata', () => {
  const r = rng(16);
  for (let miss = 1; miss <= 6; miss++) for (let run = 0; run < 60; run++) {
    const last = 8 + Math.floor(r() * 4), back = last + miss + 1, kills = randomKills(r, back, Math.floor(r() * 9)), rs = [];
    for (let d = 1; d <= last; d++) rs.push(page(kills, when(d)));
    rs.push(page(kills, when(back)));
    const from = slot(when(last)), to = slot(when(back)), out = inferKills(rs, { birth: BIRTH });
    const found = out.kills.filter((k) => k.from >= from), n = kills.filter((k) => k > from && k <= to).length;
    assert.equal(found.reduce((s, k) => s + k.lo, 0), n, describe(rs, kills));
    assert.equal(found.reduce((s, k) => s + k.hi, 0), n, describe(rs, kills));
    for (const k of found) {
      const [a, b] = killDays(k).map(dayOfIndex);
      if (miss === 1) assert.equal(a, b, 'com 1 dia perdido a data é exata');
      assert.ok(kills.some((x) => x > k.from && x <= k.to));
    }
  }
});

test('tinha 10, agora tem 12, nada saiu da janela: 2 mortes, sem data exata', () => {
  const old = Array.from({ length: 10 }, (_, i) => BIRTH + 7 * DAY + (2 + i) * HOUR), kills = [...old, BIRTH + 9 * DAY + 5 * HOUR, BIRTH + 10 * DAY + 5 * HOUR];
  const rs = [...Array.from({ length: 8 }, (_, i) => page(kills, when(i + 1))), page(kills, when(12))];
  assert.deepEqual([rs.at(-2).week, rs.at(-1).week], [10, 12]);
  const k = inferKills(rs, { birth: BIRTH }).kills.at(-1);
  assert.deepEqual([k.lo, k.hi, ...killDays(k).map(dayOfIndex)], [2, 2, '2026-12-31', '2027-01-02']);
});

test('intervalo de 7, 8, 9 e 20 dias: só o trecho fora da janela fica sem dados', () => {
  for (const g of [7, 8, 9, 20]) {
    const rs = [1, 2, 3, 3 + g].map((d) => page([], when(d))), out = inferKills(rs, { birth: BIRTH });
    const blind = out.cells.filter((c) => c.hi === Infinity);
    assert.equal(blind.reduce((s, c) => s + c.to - c.from, 0) / DAY, g - 7, `${g} dias`);
    if (g > 7) assert.deepEqual([blind[0].from, blind.at(-1).to], [slot(when(3)), slot(when(3 + g)) - 7 * DAY]);
    assert.ok(out.cells.every((c) => c.lo === 0 && (c.hi === 0 || c.hi === Infinity)));
    assert.deepEqual(out.kills, []);
  }
});

test('morte nos minutos em volta do server save: 9h50 e 10h20 deixam no dia que fechou', () => {
  for (const [h, m, expected] of [[9, 30, '2026-12-28'], [9, 44, '2026-12-28'], [9, 46, '2026-12-28'], [9, 59, '2026-12-28'], [10, 16, '2026-12-29'], [10, 40, '2026-12-29']]) {
    const kills = [when(6, h + 3) + m * MIN + 30_000], rs = [];
    for (let d = 1; d <= 9; d++) rs.push(page(kills, when(d)), page(kills, when(d, 13 + 1 / 3)));
    assert.deepEqual(inferKills(rs, { birth: BIRTH }).kills.map((k) => killDays(k).map(dayOfIndex)), [[expected, expected]], `${h}h${m}`);
  }
});

test('virada de ano e 29 de fevereiro: data exata com leituras diárias', () => {
  for (const [start, dates] of [['2026-12-23', ['2026-12-30', '2026-12-31', '2027-01-01']], ['2028-02-20', ['2028-02-28', '2028-02-29', '2028-03-01']]]) {
    const birth = Date.parse(`${start}T13:00:00Z`);
    for (const date of dates) {
      const kills = [Date.parse(`${date}T23:30:30Z`)], rs = []; // 20h30 de Brasília
      for (let d = 1; d <= 14; d++) rs.push(page(kills, when(d, undefined, birth)));
      const out = inferKills(rs, { birth });
      assert.deepEqual(out.kills.map((k) => killDays(k).map(dayOfIndex)), [[date, date]]);
      assert.equal(day(kills[0]), date);
    }
  }
});

test('leituras antes do nascimento do mundo são ignoradas', () => {
  assert.deepEqual(inferKills([{ t: BIRTH - DAY, day: 3, week: 9 }], { birth: BIRTH }), { kills: [], cells: [], between: [], divergences: [] });
  assert.deepEqual(inferKills([], { birth: BIRTH }), { kills: [], cells: [], between: [], divergences: [] });
});

test('a ordem das leituras não muda o resultado', () => {
  const r = rng(17);
  for (let run = 0; run < 100; run++) {
    const kills = randomKills(r, 40, 9), rs = []; for (let d = 1; d <= 40; d++) if (r() < 0.6) rs.push(page(kills, when(d)));
    assert.deepEqual(inferKills([...rs].sort(() => r() - 0.5), { birth: BIRTH }), inferKills(rs, { birth: BIRTH }));
  }
});

test('duas leituras no mesmo bloco de 30 min: vale a mais recente, em qualquer ordem', () => {
  const a = { t: when(3, 12.8), day: 0, week: 0 }, b = { t: when(3, 12.95), day: 1, week: 1 };
  assert.deepEqual(inferKills([b, a], { birth: BIRTH }), inferKills([a, b], { birth: BIRTH }));
});

test('meses de leituras com falhas: os limites nunca são mais apertados que o permitido', () => {
  const r = rng(18), birth = Date.parse('2027-11-20T13:00:00Z'); // passa por 31/12 e 29/02
  for (let run = 0; run < 150; run++) {
    const len = 30 + Math.floor(r() * 75), kills = randomKills(r, len, Math.floor(r() * len / 4), birth), miss = r() * 0.9, rs = [];
    for (let d = 1; d <= len; d++) if (r() > miss) rs.push(page(kills, when(d, undefined, birth)));
    if (!rs.length) continue;
    const out = inferKills(rs, { birth }), truth = wholeGraph(rs, birth);
    assert.deepEqual(out.divergences, []);
    assert.equal(out.cells[0].from, birth); assert.equal(out.cells.at(-1).to, truth.cuts.at(-1));
    for (const c of [...out.cells, ...out.kills]) {
      const [lo, hi] = truth.range(c.from, c.to), n = kills.filter((k) => k > c.from && k <= c.to).length;
      assert.ok(c.lo <= lo && c.hi >= hi && n >= c.lo && n <= c.hi, describe(rs, kills));
    }
  }
});

test('morte certa não some do histórico quando chegam leituras novas', () => {
  // dia 10: 1/1; dia 15: 0/2 (logo, uma morte entre 10 e 14); dia 19: 0/2 (só uma pode ser aquela, a outra é nova)
  const rs = [[10, 1, 1], [15, 0, 2], [19, 0, 2], [30, 1, 1]].map(([d, a, b]) => ({ t: when(d), day: a, week: b }));
  assert.deepEqual(missing(inferKills(rs.slice(0, 3), { birth: BIRTH }), wholeGraph(rs.slice(0, 3))), []); // antes da última leitura ela aparece
  assert.deepEqual(missing(inferKills(rs, { birth: BIRTH }), wholeGraph(rs)), []);
});
