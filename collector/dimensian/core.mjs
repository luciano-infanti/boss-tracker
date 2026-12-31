// Partes puras da rotina: quando rodar, validar a leitura, juntar com o que já existe e montar o aviso.
import { norm } from '../../lib/dimensian/infer.mjs';
import { buildState } from '../../lib/dimensian/state.mjs';
import { DAY, HOUR, MIN, dayKey, dayStart, gameDay, snap } from '../../lib/dimensian/time.mjs';

export const TARGET = 12 * HOUR + 50 * MIN; // 9h50 de Brasília, em UTC. Uma leitura por dia, antes do server save.

/** O horário de coleta mais recente que já passou. */
export function lastTarget(now) {
  return Math.floor((now - TARGET) / DAY) * DAY + TARGET;
}
export const isDue = (readings, now) => !readings.some((r) => r.t >= lastTarget(now) && r.t <= now);

/** Recusa leitura quebrada: gravar zero por engano estragaria o histórico. */
export function validate(entries, prev, t) {
  if (!Array.isArray(entries) || entries.length < 500) return `A página trouxe só ${entries?.length ?? 0} criaturas; o normal passa de 1.000.`;
  if (!entries.every((e) => typeof e[0] === 'string' && Number.isInteger(e[1]) && Number.isInteger(e[2]) && e[1] >= 0 && e[2] >= 0)) return 'A página mudou de formato.';
  if (prev?.n && entries.length < 0.7 * prev.n && t - prev.t < 3 * DAY) return `A lista veio cortada: ${entries.length} criaturas, contra ${prev.n} na leitura anterior.`;
  const total = entries.reduce((s, e) => s + e[1], 0);
  if (!total) return 'A coluna do último dia veio toda zerada.';
  if (prev && prev.total === total && t - prev.t > 2 * HOUR) return 'A página está congelada: os números são idênticos aos da leitura anterior.';
  return null;
}

export function toReading(entries, bosses, t) {
  const slug = new Map(bosses.flatMap((b) => [b.name, ...(b.aliases ?? [])].map((n) => [norm(n), b.slug]))), b = {}, review = [];
  for (const [name, day, week] of entries) {
    const s = slug.get(norm(name));
    if (s) { if (day || week) b[s] = [(b[s]?.[0] ?? 0) + day, (b[s]?.[1] ?? 0) + week]; } else if (week > 0 && week <= 3) review.push([name, day, week]);
  }
  return { reading: { t, n: entries.length, total: entries.reduce((s, e) => s + e[1], 0), b }, review };
}

/** Nomes raros (1 a 3 mortes na semana) que apareceram pela primeira vez. `skip`: bosses de quest e os que Luciano tirou da lista. */
export function newNames(entries, bosses, known, skip) {
  const old = new Set([...known, ...skip, ...bosses.flatMap((b) => [b.name, ...(b.aliases ?? [])])].map(norm));
  return entries.filter(([name, , week]) => week > 0 && week <= 3 && !old.has(norm(name))).map(([name]) => name);
}
export const newNamesText = (xs) => (xs.length ? `${xs.length === 1 ? 'Nome raro novo' : 'Nomes raros novos'} no Dimensian: ${names(xs)}. Se quiser acompanhar, peça para entrar na lista.` : null);

/** Junta o arquivo publicado por outro lugar com o deste Mac. Na dúvida, vale o deste Mac. */
export function merge(theirs, ours) {
  const union = (k, id) => [...new Map([...(Array.isArray(theirs?.[k]) ? theirs[k] : []), ...(ours[k] ?? [])].map((x) => [x[id], x])).values()].sort((a, b) => (a[id] < b[id] ? -1 : 1));
  return { ...theirs, ...ours, readings: union('readings', 't'), forecasts: union('forecasts', 'day') };
}

/** Acrescenta a leitura e grava a previsão do dia de jogo que está começando. */
export function ingest(pub, reading, { bosses, priors }) {
  const next = { ...pub, readings: [...pub.readings.filter((r) => r.t !== reading.t), reading].sort((a, b) => a.t - b.t), forecasts: [...(pub.forecasts ?? [])] };
  const cfg = { birth: next.birth, mode: next.mode, resetUtcHour: next.resetUtcHour, sightings: next.sightings };
  const state = buildState({ readings: next.readings, bosses, priors, cfg, now: reading.t });
  // às 9h50 o dia que interessa é o que começa às 10h
  const target = gameDay(reading.t + 30 * MIN), begin = dayStart(target);
  if (!next.forecasts.some((f) => f.day === dayKey(target))) {
    const s = buildState({ readings: next.readings, bosses, priors, cfg, now: Math.max(begin, reading.t) });
    next.forecasts.push({ day: dayKey(target), at: reading.t, ...(reading.t > begin + HOUR ? { late: true } : {}), p: Object.fromEntries(s.bosses.filter((b) => b.forecast).map((b) => [b.slug, b.forecast.today])) });
  }
  return { pub: next, state };
}

const br = (k) => `${k.slice(8)}/${k.slice(5, 7)}`;
const names = (xs) => (xs.length > 4 ? `${xs.slice(0, 4).join(', ')} e mais ${xs.length - 4}` : xs.join(', '));

/** Texto do aviso. Se a rotina ficou parada, diz quantos dias e o que morreu nesse tempo. */
export function summary(state, reading) {
  const gap = state.gaps.at(-1);
  if (gap && gap.to === snap(reading.t)) {
    const { found, maybe } = gap;
    const what = found.length ? `Nesse tempo: ${names(found.map((f) => `${f.name}${f.lo > 1 ? ` ${f.lo}x` : ''} (${f.days[0] === f.days[1] ? br(f.days[0]) : `entre ${br(f.days[0])} e ${br(f.days[1])}`})`))}.` : maybe.length || gap.lost ? '' : 'Nenhum boss da lista morreu nesse tempo.';
    const doubt = maybe.length ? `Talvez ${found.length ? 'também ' : ''}tenham morrido: ${names(maybe.map((f) => f.name))}.` : '';
    return [`Fiquei ${gap.missed} ${gap.missed === 1 ? 'dia' : 'dias'} sem rodar.`, what, doubt, gap.lost && 'Passou de 7 dias, então parte do período ficou sem dados.'].filter(Boolean).join(' ');
  }
  const day = dayKey(gameDay(snap(reading.t) - 15 * MIN - 1));
  const dead = state.bosses.filter((b) => b.kills.some((k) => k.days[0] === day && k.days[1] === day)).map((b) => b.name);
  return dead.length ? `Mortos em ${br(day)}: ${names(dead)}.` : `Nenhum boss da lista morreu em ${br(day)}.`;
}
