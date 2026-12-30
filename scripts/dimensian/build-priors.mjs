// Gera data/dimensian/priors.json: mortes (E) e dias expostos (N) por idade, somando os 14 mundos antigos.
import fs from 'node:fs';
import { loadHistory } from './history.mjs';
import { MAX_AGE, emptyCounts, filter } from '../../lib/dimensian/model.mjs';
const flat = new Float64Array(MAX_AGE + 1).fill(0.1), out = {};
const r = (x) => Math.round(x * 100) / 100;
for (const [b, ws] of Object.entries(loadHistory())) {
  const c = emptyCounts(); let events = 0;
  for (const s of Object.values(ws)) { filter(s, flat, s.open.length, c); events += s.spans.length; }
  if (events) out[b] = { events, E: Array.from(c.E.slice(1), r), N: Array.from(c.N.slice(1), r) };
}
const list = new Set(JSON.parse(fs.readFileSync(new URL('../../data/dimensian/bosses.json', import.meta.url))).map((b) => b.name.toLowerCase()));
for (const k of Object.keys(out)) if (!list.has(k)) delete out[k];
fs.writeFileSync(new URL('../../data/dimensian/priors.json', import.meta.url), JSON.stringify(out));
console.log(Object.keys(out).length, 'bosses com histórico');
