// Lê o histórico antigo (14 mundos, nov/2025 a fev/2026) como sequências por boss e mundo.
import fs from 'node:fs';
import { norm } from '../../lib/dimensian/infer.mjs';
import { keyToDay } from '../../lib/dimensian/time.mjs';

export function loadHistory(file = new URL('../../supabase_export.json', import.meta.url)) {
  const rows = JSON.parse(fs.readFileSync(file, 'utf8')).tables.kill_history.data;
  const seen = {}, kills = {};
  for (const r of rows) {
    const [d, m, y] = r.date.split('/');
    const day = keyToDay(`${y}-${m}-${d}`), b = norm(r.boss_name);
    (seen[r.world] ??= new Set()).add(day);
    ((kills[b] ??= {})[r.world] ??= new Set()).add(day);
  }
  const out = {}; // boss -> mundo -> { open, spans, startAge, first }
  for (const [b, ws] of Object.entries(kills)) for (const [w, set] of Object.entries(ws)) {
    const end = Math.max(...seen[w]), first = Math.min(...set) + 1; // começa a contar depois da primeira morte
    const open = [], spans = [];
    for (let d = first; d <= end; d++) {
      open.push(seen[w].has(d) ? 0 : 1); // dia sem nenhum registro no mundo = coleta falhou
      if (set.has(d)) spans.push({ a: d - first, b: d - first, lo: 1, hi: 1 });
    }
    if (open.length) (out[b] ??= {})[w] = { first, open, spans, startAge: 1 };
  }
  return out;
}
