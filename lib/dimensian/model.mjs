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

/** Peso de observar `c` dias com morte em um trecho que teve de lo a hi mortes. `sure`: há um dia de morte certa no meio, que pode ter tido duas. */
const spanWeight = (c, { lo, hi, sure }, extra) => (c > hi || (c < 1 && !sure) ? 0 : c >= lo ? 1 : extra ** (lo - c));

/**
 * Para cada dia e cada contagem `c` de mortes no trecho aberto: o que acontece com e sem morte, como [peso, próxima contagem].
 * Uma morte de dia certo não conta para o trecho em volta. Dois trechos podem dividir um dia: a morte dele conta para um ou para o outro.
 */
function plan(seq, n, C, extra) {
  const span = new Array(n).fill(null), begins = new Array(n).fill(null), sure = new Array(n).fill(false);
  for (const s of seq.spans) if (s.a === s.b && s.a < n) sure[s.a] = true;
  let prev = null;
  for (const x of seq.spans.filter((s) => s.a !== s.b && s.b < n).sort((x, y) => x.a - y.a)) {
    const s = { ...x, a: Math.max(x.a, prev?.b ?? 0) };
    if (s.a >= s.b) continue;
    s.sure = sure.slice(s.a, s.b + 1).includes(true);
    if (span[s.a]) begins[s.a] = s; else span[s.a] = s;
    for (let d = s.a + 1; d <= s.b; d++) span[d] = s;
    prev = s;
  }
  const rules = Array.from({ length: n }, (_, d) => {
    const s = span[d], end = s?.b === d, k = seq.open[d];
    const go = (w, c, next) => { const v = end ? w * spanWeight(c, s, extra) : w; return v > 0 && c < C ? [[v, next ?? (end ? 0 : c)]] : []; };
    return Array.from({ length: C }, (_, c) => (sure[d]
      ? { yes: go(1, c), no: [] }
      : { yes: s ? [...go(k, c + 1), ...(begins[d] ? go(k, c, 1) : [])] : go(k, c), no: go(1, c) }));
  });
  return { rules, sure };
}

/**
 * Avança a distribuição de idade pelos dias 0..n-1.
 * seq = { open: number[], spans: [{a,b,lo,hi}], startAge?: number }
 * Com `counts`, também soma as mortes e exposições esperadas por idade (passo E do EM).
 */
export function filter(seq, h, n = seq.open.length, counts = null, opt = DEFAULTS) {
  const C = 1 + Math.max(0, ...seq.spans.map((s) => (s.a === s.b ? 0 : Math.min(s.b - s.a + 1, s.hi))));
  const { rules, sure } = plan(seq, n, C, opt.extraKill);
  const W = MAX_AGE + 1, idx = (a, c) => c * W + a;
  let cur = new Float64Array(W * C);
  cur[idx(Math.min(MAX_AGE, seq.startAge ?? 1), 0)] = 1;
  const alphas = [], logs = [];
  let ll = 0;
  for (let d = 0; d < n; d++) {
    if (counts) alphas.push(cur);
    const nx = new Float64Array(W * C);
    let tot = 0;
    for (let c = 0; c < C; c++) {
      const { yes, no } = rules[d][c];
      for (let a = 1; a <= MAX_AGE; a++) {
        const p = cur[idx(a, c)];
        if (!p) continue;
        for (const [w, to] of yes) { const v = p * h[a] * w; nx[idx(1, to)] += v; tot += v; }
        for (const [w, to] of no) { const v = p * (1 - h[a]) * w; nx[idx(Math.min(MAX_AGE, a + 1), to)] += v; tot += v; }
      }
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
      for (let c = 0; c < C; c++) {
        const { yes, no } = rules[d][c];
        for (let a = 1; a <= MAX_AGE; a++) {
          let y = 0, x = 0;
          for (const [w, to] of yes) y += (h[a] * w * B[idx(1, to)]) / z;
          for (const [w, to] of no) x += ((1 - h[a]) * w * B[idx(Math.min(MAX_AGE, a + 1), to)]) / z;
          nb[idx(a, c)] = x + y;
          const p = A[idx(a, c)];
          if (p) { counts.E[a] += p * y; counts.N[a] += p * (x + y); }
        }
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

/** Distribuição do dia da próxima morte. pmf[0] = hoje; age[0] = chance de já ter morrido hoje. `openToday` = fração do dia que ainda conta. */
export function nextKill(age, h, openToday = 1, horizon = 90) {
  let cur = age, alive = 1;
  const pmf = [];
  for (let t = 0; t < horizon; t++) {
    const nx = new Float64Array(MAX_AGE + 1);
    let k = 0, no = cur[0];
    nx[1] = cur[0];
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

/** Menor faixa de dias que junta a chance `mass` e contém a faixa `core`. Sempre pega o miolo mais provável. Fim nulo = além do horizonte. */
export function shortest(pmf, mass, core = null) {
  let best = null;
  for (let a = 0; a <= (core?.[0] ?? pmf.length - 1); a++) {
    for (let b = a, s = 0; b < pmf.length && (!best || b - a < best[1] - best[0]); b++) {
      s += pmf[b];
      if (s >= mass && b >= (core?.[1] ?? 0)) { best = [a, b]; break; }
    }
  }
  return best ?? [Math.min(quantileDay(pmf, (1 - mass) / 2) ?? Infinity, core?.[0] ?? Infinity), null].map((x) => (x === Infinity ? null : x));
}
