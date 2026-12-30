// Esconde um mundo por vez e prevê suas mortes, dia a dia. Uso: node scripts/dimensian/backtest.mjs [fração de dias perdidos]
import fs from 'node:fs';
import { loadHistory } from './history.mjs';
import { norm } from '../../lib/dimensian/infer.mjs';
import { DEFAULTS, MAX_AGE, emptyCounts, filter, fit, hazard } from '../../lib/dimensian/model.mjs';

const H = loadHistory();
const list = JSON.parse(fs.readFileSync(new URL('../../data/dimensian/bosses.json', import.meta.url))).filter((b) => b.kind === 'tempo').map((b) => norm(b.name));
const count = (seqs) => { const c = emptyCounts(); const flat = new Float64Array(MAX_AGE + 1).fill(0.1); for (const s of seqs) filter(s, flat, s.open.length, c); return c; };
let seed = 11; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

export function run({ opt = DEFAULTS, miss = 0, refit = 14, naive = false, worlds = null } = {}) {
  let ll = 0, br = 0, n = 0, K = 0; const byDay = {}, cal = {};
  for (const b of list) for (const w of Object.keys(H[b] ?? {})) {
    if (worlds && !worlds.includes(w)) continue;
    const s = H[b][w], tr = Object.entries(H[b]).filter(([x]) => x !== w).map(([, x]) => x);
    if (tr.reduce((t, x) => t + x.spans.length, 0) < 5) continue;
    const prior = count(tr), kill = new Set(s.spans.map((x) => x.a));
    // apaga dias ao acaso: a morte vira "em algum dia deste intervalo"
    const lost = s.open.map(() => rnd() < miss);
    const known = s.open.map((o, i) => (o ? Infinity : i)), spans = []; // known[i]: dia em que soubemos que i não teve morte
    let run = null;
    for (let i = 0; i < s.open.length; i++) {
      if (lost[i]) { run ??= { a: i, c: 0 }; if (kill.has(i)) run.c++; known[i] = naive ? i : Infinity; continue; }
      if (run) {
        if (kill.has(i)) run.c++;
        for (let d = run.a; d <= i; d++) known[d] = run.c && !naive ? Infinity : naive ? d : i;
        if (run.c && !naive) spans.push({ a: run.a, b: i, lo: run.c, hi: run.c });
        else if (naive && kill.has(i)) spans.push({ a: i, b: i, lo: 1, hi: 1 });
        run = null;
      } else if (kill.has(i)) spans.push({ a: i, b: i, lo: 1, hi: 1 });
    }
    let h = hazard(prior.E, prior.N, opt);
    const cut = (e) => ({ startAge: 1, open: known.slice(0, e).map((k) => (k < e ? 0 : 1)), spans: spans.filter((x) => x.b < e) });
    for (let d = 0; d < s.open.length; d++) {
      if (d && d % refit === 0 && opt.ownWeight) h = fit(prior, [cut(d)], opt, 1).h;
      if (s.open[d]) continue;
      const { age } = filter(cut(d), h, d);
      let p = 0; for (let a = 1; a <= MAX_AGE; a++) p += age[a] * h[a];
      p = Math.min(0.999, Math.max(1e-4, p));
      const y = kill.has(d) ? 1 : 0;
      ll -= y ? Math.log(p) : Math.log(1 - p); br += (p - y) ** 2; n++; K += y;
      (byDay[w + (s.first + d)] ??= []).push([p, y]);
      const c = (cal[Math.min(9, Math.floor(p * 10))] ??= [0, 0, 0]); c[0] += p; c[1] += y; c[2]++;
    }
  }
  const top = (k) => Object.values(byDay).reduce((t, v) => t + v.sort((x, y) => y[0] - x[0]).slice(0, k).reduce((q, x) => q + x[1], 0), 0) / K;
  return { n, mortes: K, logloss: +(ll / n).toFixed(4), brier: +(br / n).toFixed(5), top5: +top(5).toFixed(3), top10: +top(10).toFixed(3), top15: +top(15).toFixed(3), cal: Object.entries(cal).map(([, c]) => `${(c[0] / c[2]).toFixed(2)}>${(c[1] / c[2]).toFixed(2)} (${c[2]})`).join('  ') };
}

if (process.argv[1]?.endsWith('backtest.mjs')) {
  const [miss, mode] = [Number(process.argv[2] ?? 0), process.argv[3]];
  // com dias perdidos o cálculo é bem mais pesado: usa 3 mundos
  console.log(mode ?? 'modelo', miss, run({ miss, naive: mode === 'ignorando', worlds: miss || mode ? ['Elysian', 'Mystian', 'Bellum'] : null }));
}
