// Lê o histórico antigo (14 mundos, nov/2025 a fev/2026) como sequências por boss e mundo.
// data/history.json: { mundo: { boss: ['2025-11-10', ...] } }
import fs from 'node:fs';
import { norm } from '../../lib/dimensian/infer.mjs';
import { MAX_AGE, emptyCounts, filter, hazard } from '../../lib/dimensian/model.mjs';
import { keyToDay } from '../../lib/dimensian/time.mjs';

export function loadHistory(file = new URL('../../data/history.json', import.meta.url)) {
  const out = {}; // boss -> mundo -> { open, spans, startAge, first }
  for (const [w, bosses] of Object.entries(JSON.parse(fs.readFileSync(file, 'utf8')))) {
    const kills = new Map();
    for (const [name, days] of Object.entries(bosses)) {
      const b = norm(name), set = kills.get(b) ?? kills.set(b, new Set()).get(b);
      for (const d of days) set.add(keyToDay(d));
    }
    const seen = new Set([...kills.values()].flatMap((s) => [...s])), end = Math.max(...seen);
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
