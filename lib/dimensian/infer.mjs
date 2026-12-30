// Reconstrói as mortes de um boss a partir de leituras de "Last Day" e "Last Week".
//
// Seja S(t) o total de mortes até o instante t. Cada leitura diz quanto S cresceu em duas janelas:
//   S(T) - S(T - 24h) = Last Day        S(T) - S(T - 7 dias) = Last Week
// S nunca diminui. Isso é um sistema de restrições de diferença: o menor caminho entre dois cortes
// dá o mínimo e o máximo EXATOS de mortes entre eles. Dias sem leitura saem naturalmente:
// se "Last Week" foi de 10 para 12, o cálculo soma de volta o que saiu da janela de 7 dias
// e devolve quantas mortes novas houve e entre quais horários.
import { DAY, HOUR, MIN, snap, gameDay, dayStart, SERVER_SAVE_UTC_HOUR } from './time.mjs';

export const norm = (s) => s.toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim();

/** Início das duas janelas para uma leitura feita em `t`. */
export function windows(t, cfg) {
  if (cfg.mode === 'reset') {
    const h = (cfg.resetUtcHour ?? SERVER_SAVE_UTC_HOUR) * HOUR;
    const last = Math.floor((t - 1 - h) / DAY) * DAY + h;
    return { day: last, week: last - 6 * DAY };
  }
  return { day: t - DAY, week: t - 7 * DAY };
}

function closure(n, edges) {
  const U = Array.from({ length: n }, (_, i) => { const r = new Float64Array(n).fill(Infinity); r[i] = 0; return r; });
  for (let i = 1; i < n; i++) U[i][i - 1] = 0; // S não diminui
  for (const [a, b, lo, hi] of edges) {
    if (hi < U[a][b]) U[a][b] = hi;
    if (-lo < U[b][a]) U[b][a] = -lo;
  }
  for (let k = 0; k < n; k++) {
    const K = U[k];
    for (let i = 0; i < n; i++) {
      const R = U[i], x = R[k];
      if (x === Infinity) continue;
      for (let j = 0; j < n; j++) { const v = x + K[j]; if (v < R[j]) R[j] = v; }
    }
    if (U[k][k] < 0) return null;
  }
  for (let i = 0; i < n; i++) if (U[i][i] < 0) return null;
  return U;
}

const clean = (x) => (x === 0 ? 0 : x); // evita -0

/** Como `closure`, mas junta antes os cortes que uma janela com zero mortes prova serem iguais. Boss raro vira meia dúzia de pontos. */
function tighten(n, edges) {
  const same = new Uint8Array(n), rep = new Int32Array(n);
  for (const [a, b, , hi] of edges) if (hi === 0) same.fill(1, a + 1, b + 1);
  for (let i = 1; i < n; i++) rep[i] = rep[i - 1] + (same[i] ? 0 : 1);
  const U = closure(rep[n - 1] + 1, edges.map(([a, b, lo, hi]) => [rep[a], rep[b], lo, hi]));
  return U && ((i, j) => U[rep[i]][rep[j]]);
}

/** Resolve uma janela de leituras. Se os números do site se contradizem, dá a menor folga possível à leitura. */
function solve(cuts, groups) {
  const at = new Map(cuts.map((c, i) => [c, i]));
  const edges = (g, s) => g.cons.map((c) => [at.get(c.a), at.get(c.b), Math.max(0, c.lo - s), c.hi + s]);
  let U = tighten(cuts.length, groups.flatMap((g) => edges(g, 0)));
  if (U) return { U, slack: [] };
  const kept = [], slack = [];
  for (const g of groups) {
    for (let s = 0; ; s++) {
      const add = edges(g, s), r = tighten(cuts.length, [...kept, ...add]);
      if (r) { kept.push(...add); U = r; if (s) slack.push({ t: g.t, by: s }); break; }
    }
  }
  return { U, slack };
}

/**
 * @param readings [{ t: ms, day: n, week: n }] do boss, em qualquer ordem
 * @param cfg { birth: ms, mode: 'rolling'|'reset', resetUtcHour?, sightings?: ms[] }
 * @returns { kills: [{from,to,lo,hi}], cells: [{from,to,lo,hi}], between: [{from,to,lo,hi}], divergences: [{t,by}] }
 *   kills: mortes certas, cada uma no menor intervalo possível (from, to].
 *   cells: mínimo e máximo de mortes entre cada par de cortes vizinhos.
 *   between: o mesmo entre cada leitura e a seguinte.
 */
export function inferKills(readings, cfg) {
  const { birth } = cfg;
  const bySlot = new Map();
  for (const r of [...readings].sort((a, b) => a.t - b.t)) { const t = snap(r.t); if (t > birth) bySlot.set(t, { ...r, t }); } // a última leitura do bloco vale
  const rs = [...bySlot.values()].sort((a, b) => a.t - b.t);
  if (!rs.length) return { kills: [], cells: [], between: [], divergences: [] };
  const clip = (t) => Math.max(t, birth);
  const groups = rs.map((r) => {
    const w = windows(r.t, cfg);
    return { t: r.t, cons: [
      { a: clip(w.week), b: r.t, lo: r.week, hi: r.week },
      ...(r.day === null ? [] : [{ a: clip(w.day), b: r.t, lo: r.day, hi: r.day }]), // null = coluna não anotada
    ] };
  });
  for (const s of cfg.sightings ?? []) {
    const b = snap(s), a = clip(b - 30 * MIN);
    if (b > birth && b <= rs.at(-1).t) groups.push({ t: b, cons: [{ a, b, lo: 1, hi: Infinity }] });
  }
  groups.sort((x, y) => x.t - y.t);
  const all = [...new Set([birth, ...groups.flatMap((g) => g.cons.flatMap((c) => [c.a, c.b]))])].sort((a, b) => a - b);

  const kills = [], cells = [], between = [], div = new Map();
  let p = all[0];
  const end = all.at(-1);
  while (p < end) {
    const lo = p - 30 * DAY, hi = p + 38 * DAY; // contexto dos dois lados: uma leitura distante ainda pode provar uma morte
    const gs = groups.filter((g) => g.cons.every((c) => c.a >= lo && c.b <= hi));
    const cuts = all.filter((c) => c >= lo && c <= hi);
    const { U, slack } = solve(cuts, gs);
    const i0 = cuts.indexOf(p);
    const last = hi >= end;
    const stop = last ? end : p + 14 * DAY; // o resto da janela serve só de contexto
    let from = i0;
    for (let j = i0 + 1; j < cuts.length && cuts[j] <= stop; j++) {
      if (-U(j, from) < 1) continue;
      let i = j - 1;
      while (-U(j, i) < 1) i--;
      kills.push({ from: cuts[i], to: cuts[j], lo: clean(-U(j, i)), hi: U(i, j) });
      from = j;
    }
    let next = last ? end : from > i0 ? cuts[from] : cuts.filter((c) => c <= p + 8 * DAY && c > p).at(-1);
    next ??= cuts[i0 + 1] ?? all.find((c) => c > p);
    for (let j = i0 + 1; j < cuts.length && cuts[j] <= next; j++) cells.push({ from: cuts[j - 1], to: cuts[j], lo: clean(-U(j, j - 1)), hi: U(j - 1, j) });
    if (cuts.at(-1) < next) cells.push({ from: p, to: next, lo: 0, hi: Infinity });
    for (let i = 1; i < rs.length; i++) {
      const from = rs[i - 1].t, to = rs[i].t;
      if (from < p || from >= next) continue;
      const a = cuts.indexOf(from), b = cuts.indexOf(to);
      between.push(b < 0 ? { from, to, lo: 0, hi: Infinity } : { from, to, lo: clean(-U(b, a)), hi: U(a, b) });
    }
    for (const s of slack) div.set(s.t, Math.max(s.by, div.get(s.t) ?? 0));
    p = next;
  }
  return { kills, cells, between, divergences: [...div].map(([t, by]) => ({ t, by })) };
}

/** Dias de jogo em que uma morte em (from, to] pode ter caído. Os 15 min em volta do save ficam no dia que fechou. */
export function killDays(k) {
  const a = gameDay(k.from + 15 * MIN), b = gameDay(k.to - 15 * MIN - 1);
  return a > b ? [b, b] : [a, b];
}

/**
 * Converte a reconstrução em observações por dia de jogo, no formato do modelo.
 * open[d] = fração do dia em que uma morte ainda pode ter escapado (0 = certeza de que não morreu, 1 = não sabemos).
 */
export function toDays({ kills, cells }, birth, today) {
  const first = gameDay(birth), n = today - first + 1;
  const open = new Array(n).fill(1), seen = new Array(n).fill(0), maybe = new Array(n).fill(false);
  const each = (from, to, fn) => {
    for (let d = Math.max(first, gameDay(from)); d <= Math.min(today, gameDay(to - 1)); d++) {
      fn(d - first, (Math.min(to, dayStart(d + 1)) - Math.max(from, dayStart(d))) / DAY);
    }
  };
  for (const c of cells) each(c.from, c.to, (i, f) => { if (c.hi === 0) seen[i] += f; else if (f > 1 / 48) maybe[i] = true; });
  for (let i = 0; i < n; i++) open[i] = maybe[i] ? 1 : Math.max(0, 1 - seen[i] - 1e-9);
  const spans = [];
  for (const k of kills) {
    const [a, b] = killDays(k).map((d) => d - first);
    if (b < 0 || a >= n) continue;
    spans.push({ a: Math.max(0, a), b: Math.min(n - 1, b), lo: k.lo, hi: k.hi });
  }
  return { first, open, spans };
}
