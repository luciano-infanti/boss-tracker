// Gera data/dimensian/priors.json: mortes (E) e dias expostos (N) por idade, somando os 14 mundos antigos.
// skill = quanto o intervalo do boss é regular, medido em mundos escondidos (0 a 1).
// dates = datas diferentes com morte: um evento no mesmo dia em dez mundos não é um intervalo de respawn.
import fs from 'node:fs';
import { countPrior, loadHistory, measureSkill } from './history.mjs';
import { norm } from '../../lib/dimensian/infer.mjs';

const file = (f) => new URL(`../../data/dimensian/${f}`, import.meta.url);
const list = new Set(JSON.parse(fs.readFileSync(file('bosses.json'))).map((b) => norm(b.name)));
const r = (x) => Math.round(x * 100) / 100, out = {};
for (const [b, worlds] of Object.entries(loadHistory()).sort(([x], [y]) => (x < y ? -1 : 1))) {
  const seqs = Object.values(worlds), events = seqs.reduce((t, s) => t + s.spans.length, 0);
  if (!list.has(b)) continue; // com zero intervalos também entra: prova que o boss existe no RubinOT
  const c = countPrior(seqs);
  out[b] = { events, dates: new Set(seqs.flatMap((s) => s.spans.map((x) => s.first + x.a))).size, skill: Math.max(0, r(measureSkill(seqs))), E: Array.from(c.E.slice(1), r), N: Array.from(c.N.slice(1), r) };
}
fs.writeFileSync(file('priors.json'), JSON.stringify(out));
console.log(Object.keys(out).length, 'bosses com histórico');
