// Lê o histórico antigo (14 mundos, nov/2025 a fev/2026) como sequências por boss e mundo.
// data/history.json: { mundo: { boss: ['2025-11-10', ...] } }
import fs from 'node:fs';
import { norm } from '../../lib/dimensian/infer.mjs';
import { MAX_AGE, emptyCounts, filter, hazard } from '../../lib/dimensian/model.mjs';
import { keyToDay } from '../../lib/dimensian/time.mjs';

// Nestas datas a coleta antiga anotou a mesma morte em dois dias seguidos: metade das mortes de bosses lentos
// reaparece no dia seguinte, contra 2,5% nas outras datas. Vale a primeira.
const TWICE = ['2025-12-19', '2025-12-18', '2025-12-04'].map(keyToDay);
const SLOW = 5; // mediana do intervalo, em dias; em boss mais rápido, morrer dois dias seguidos é normal

function dropRepeats(byWorld) {
  const gaps = {};
  for (const kills of Object.values(byWorld)) for (const [b, set] of kills) {
    const d = [...set].sort((x, y) => x - y);
    (gaps[b] ??= []).push(...d.slice(1).map((x, i) => x - d[i]));
  }
  const slow = (b) => { const g = gaps[b].sort((x, y) => x - y); return g.length > 0 && g[g.length >> 1] >= SLOW; };
  for (const kills of Object.values(byWorld)) for (const [b, set] of kills) if (slow(b)) for (const d of TWICE) if (set.has(d)) set.delete(d + 1);
}

export function loadHistory(file = new URL('../../data/history.json', import.meta.url)) {
  const out = {}, byWorld = {}, days = {}; // out: boss -> mundo -> { open, spans, startAge, first }
  for (const [w, bosses] of Object.entries(JSON.parse(fs.readFileSync(file, 'utf8')))) {
    const kills = new Map();
    for (const [name, days] of Object.entries(bosses)) {
      const b = norm(name), set = kills.get(b) ?? kills.set(b, new Set()).get(b);
      for (const d of days) set.add(keyToDay(d));
    }
    byWorld[w] = kills;
    days[w] = new Set([...kills.values()].flatMap((s) => [...s])); // antes da limpeza: o dia foi coletado
  }
  dropRepeats(byWorld);
  for (const [w, kills] of Object.entries(byWorld)) {
    const seen = days[w], end = Math.max(...seen);
    for (const [b, set] of kills) {
      const first = Math.min(...set) + 1; // começa a contar depois da primeira morte
      const open = [], spans = [];
      for (let d = first; d <= end; d++) {
        open.push(seen.has(d) ? 0 : 1); // dia sem nenhum registro no mundo = coleta falhou
        if (set.has(d)) spans.push({ a: d - first, b: d - first, lo: 1, hi: 1 });
      }
      if (open.length) (out[b] ??= {})[w] = { first, open, spans, startAge: 1 };
    }
  }
  return out;
}

/** Mortes e exposições por idade. Os dias em que a coleta falhou usam a curva do próprio boss, refeita duas vezes, e não um chute igual para todos. */
export function countPrior(seqs) {
  let h = new Float64Array(MAX_AGE + 1).fill(0.1), c;
  for (let i = 0; i < 3; i++) {
    c = emptyCounts();
    for (const s of seqs) filter(s, h, s.open.length, c);
    h = hazard(c.E, c.N);
  }
  return c;
}

/**
 * Quanto a curva ajuda a prever este boss: esconde um mundo por vez, prevê cada dia com os outros e compara
 * com um chute igual para todos os dias. 0 = nasce ao acaso, 1 = previsão perfeita. Com poucas mortes, puxa para 0.
 */
export function measureSkill(seqs) {
  let model = 0, flat = 0, kills = 0;
  const loss = (p, died) => -Math.log(died ? p : 1 - p);
  seqs.forEach((s, hidden) => {
    const rest = seqs.filter((_, i) => i !== hidden);
    if (!rest.length) return;
    const c = countPrior(rest), h = hazard(c.E, c.N), died = new Set(s.spans.map((x) => x.a));
    const base = (rest.reduce((t, x) => t + x.spans.length, 0) + 0.5) / (rest.reduce((t, x) => t + x.open.filter((o) => !o).length, 0) + 15);
    let age = 1;
    s.open.forEach((unknown, d) => {
      const y = died.has(d);
      if (!unknown) { model += loss(Math.min(0.999, Math.max(1e-4, h[Math.min(MAX_AGE, age)])), y); flat += loss(base, y); kills += y; }
      age = y ? 1 : age + 1;
    });
  });
  return flat ? (1 - model / flat) * (kills / (kills + 20)) : 0;
}
