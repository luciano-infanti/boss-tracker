// Previsão: h(a) = chance de o boss morrer no dia, dado que a última morte foi há `a` dias.
// A curva parte do histórico de outros mundos e é atualizada com o Dimensian.
// A idade `a` nem sempre é conhecida (dias sem leitura, morte com data incerta), então o modelo
// carrega a distribuição de todas as idades possíveis em vez de escolher uma.
export const MAX_AGE = 120;
export const DEFAULTS = { shrink: 4, ownWeight: 3, wide: 20, floor: 0.002, extraKill: 0.1 };

/** Suaviza contagens e puxa para a taxa média do boss quando há poucos casos. */
export function hazard(E, N, { shrink = DEFAULTS.shrink, floor = DEFAULTS.floor, wide = DEFAULTS.wide } = {}) {
  let e = 0, n = 0;
  for (let a = 1; a <= MAX_AGE; a++) { e += E[a]; n += N[a]; }
  const base = (e + 0.5) / (n + 15);
  const h = new Float64Array(MAX_AGE + 1);
  for (let a = 1; a <= MAX_AGE; a++) {
    const width = a < wide ? 1 : Math.round(a / (wide * 0.66)); // idades altas têm menos dados: vizinhança maior
    let se = shrink * base, sn = shrink;
    for (let o = -width; o <= width; o++) {
      const b = a + o;
      if (b < 1 || b > MAX_AGE) continue;
      const w = 1 - Math.abs(o) / (width + 1);
      se += w * E[b]; sn += w * N[b];
    }
    h[a] = Math.min(0.97, Math.max(floor, se / sn));
  }
  return h;
}

export const emptyCounts = () => ({ E: new Float64Array(MAX_AGE + 1), N: new Float64Array(MAX_AGE + 1) });

/** Peso de observar `c` dias com morte em um trecho que teve de lo a hi mortes. */
const spanWeight = (c, lo, hi, extra) => (c < 1 || c > hi ? 0 : c >= lo ? 1 : extra ** (lo - c));

function plan(seq, n) {
  const span = new Array(n).fill(null), sure = new Array(n).fill(false);
  const multi = [];
  for (const s of seq.spans) if (s.a === s.b) { if (s.a < n) sure[s.a] = true; } else multi.push({ ...s });
  multi.sort((x, y) => x.a - y.a);
  let free = 0;
  for (const s of multi) {
    s.a = Math.max(s.a, free);
    if (s.a > s.b || s.b >= n) continue;
    for (let d = s.a; d <= s.b; d++) span[d] = s;
    free = s.b + 1;
  }
  return { span, sure };
}

/**
 * Avança a distribuição de idade pelos dias 0..n-1.
 * seq = { open: number[], spans: [{a,b,lo,hi}], startAge?: number }
 * Com `counts`, também soma as mortes e exposições esperadas por idade (passo E do EM).
 */
export function filter(seq, h, n = seq.open.length, counts = null, opt = DEFAULTS) {
  const { span, sure } = plan(seq, n);
  const C = 1 + Math.max(0, ...seq.spans.map((s) => (s.a === s.b ? 0 : Math.min(s.b - s.a + 1, s.hi))));
  const W = MAX_AGE + 1, idx = (a, c) => c * W + a;
  let cur = new Float64Array(W * C);
  cur[idx(Math.min(MAX_AGE, seq.startAge ?? 1), 0)] = 1;
  const alphas = [], logs = [];
  let ll = 0;
  const step = (d, a, c) => { // [peso com morte, contagem, peso sem morte]
    const inSpan = span[d];
    const k = sure[d] ? 1 : inSpan ? seq.open[d] : seq.open[d];
    return { yes: h[a] * k, no: sure[d] ? 0 : 1 - h[a], c2: inSpan ? c + 1 : c };
  };
  const close = (d, c) => (span[d] && span[d].b === d ? spanWeight(c, span[d].lo, span[d].hi, opt.extraKill) : 1);
  const after = (d, c) => (span[d] && span[d].b === d ? 0 : c);
  for (let d = 0; d < n; d++) {
    if (counts) alphas.push(cur);
    const nx = new Float64Array(W * C);
    let tot = 0;
    for (let c = 0; c < C; c++) for (let a = 1; a <= MAX_AGE; a++) {
      const p = cur[idx(a, c)];
      if (!p) continue;
      const s = step(d, a, c);
      if (s.yes && s.c2 < C) { const v = p * s.yes * close(d, s.c2); nx[idx(1, after(d, s.c2))] += v; tot += v; }
      if (s.no) { const v = p * s.no * close(d, c); nx[idx(Math.min(MAX_AGE, a + 1), after(d, c))] += v; tot += v; }
    }
    if (!(tot > 0)) { // observação impossível para o modelo: recomeça na morte mais recente conhecida
      nx.fill(0); nx[idx(sure[d] ? 1 : 2, 0)] = 1; tot = 1;
      logs.push(null);
    } else { for (let i = 0; i < nx.length; i++) nx[i] /= tot; ll += Math.log(tot); logs.push(tot); }
    cur = nx;
  }
  if (counts) {
    let B = new Float64Array(W * C).fill(1);
    for (let d = n - 1; d >= 0; d--) {
      const A = alphas[d], nb = new Float64Array(W * C), z = logs[d];
      if (z === null) { B = nb.fill(1); continue; }
      for (let c = 0; c < C; c++) for (let a = 1; a <= MAX_AGE; a++) {
        const s = step(d, a, c);
        const y = s.yes && s.c2 < C ? (s.yes * close(d, s.c2) * B[idx(1, after(d, s.c2))]) / z : 0;
        const x = s.no ? (s.no * close(d, c) * B[idx(Math.min(MAX_AGE, a + 1), after(d, c))]) / z : 0;
        nb[idx(a, c)] = x + y;
        const p = A[idx(a, c)];
        if (p) { counts.E[a] += p * y; counts.N[a] += p * (x + y); }
      }
      B = nb;
    }
  }
  const age = new Float64Array(W);
  for (let c = 0; c < C; c++) for (let a = 1; a < W; a++) age[a] += cur[idx(a, c)];
  return { age, ll };
}

/** Curva do boss: contagens de outros mundos + contagens esperadas do Dimensian (peso maior). */
export function fit(prior, seqs, opt = DEFAULTS, rounds = 3) {
  let h = hazard(prior.E, prior.N, opt), own = emptyCounts();
  for (let r = 0; r < rounds && seqs.length; r++) {
    own = emptyCounts();
    for (const s of seqs) filter(s, h, s.open.length, own, opt);
    const E = prior.E.map((x, a) => x + opt.ownWeight * own.E[a]);
    const N = prior.N.map((x, a) => x + opt.ownWeight * own.N[a]);
    h = hazard(E, N, opt);
  }
  return { h, own };
}

/** Distribuição do dia da próxima morte. pmf[0] = hoje. `openToday` = fração do dia que ainda conta. */
export function nextKill(age, h, openToday = 1, horizon = 90) {
  let cur = age, alive = 1;
  const pmf = [];
  for (let t = 0; t < horizon; t++) {
    const nx = new Float64Array(MAX_AGE + 1);
    let k = 0, no = 0;
    for (let a = 1; a <= MAX_AGE; a++) {
      if (!cur[a]) continue;
      const y = cur[a] * h[a] * (t === 0 ? openToday : 1);
      k += y; const v = cur[a] * (1 - h[a]); no += v; nx[Math.min(MAX_AGE, a + 1)] += v;
    }
    const z = k + no;
    pmf.push((alive * k) / z);
    alive *= no / z;
    for (let a = 1; a <= MAX_AGE; a++) nx[a] /= no || 1;
    cur = nx;
  }
  return { pmf, never: alive };
}

export function quantileDay(pmf, q) {
  let s = 0;
  for (let i = 0; i < pmf.length; i++) { s += pmf[i]; if (s >= q) return i; }
  return null; // além do horizonte
}
