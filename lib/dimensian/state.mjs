// Junta leituras, reconstrução e modelo no que o site mostra. Sem rede e sem relógio próprio: `now` vem de fora.
import { inferKills, killDays, norm, toDays } from './infer.mjs';
import { emptyCounts, filter, fit, nextKill, shortest, MAX_AGE } from './model.mjs';
import { BRT, DAY, HOUR, MIN, dayKey, dayStart, gameDay, snap } from './time.mjs';

export const MIN_PRIOR_EVENTS = 8; // abaixo disso o histórico antigo não sustenta uma previsão
export const MIN_PRIOR_DATES = 5;  // um evento no mesmo dia em vários mundos conta uma vez só
export const MIN_OWN_KILLS = 4;    // mortes no Dimensian que bastam para prever sem histórico antigo

const round = (x, k = 4) => Math.round(x * 10 ** k) / 10 ** k;
/**
 * Confiança: o que conta é se o boss nasce em intervalos regulares, medido no histórico (`skill`), e não só o total de mortes.
 * Com menos de 15 mortes a curva erra a quantidade. Sem medida (boss só do Dimensian), não passa de média.
 */
function level(skill, kills) {
  if (kills < 15) return 'baixa';
  if (skill === undefined) return 'media';
  return skill >= 0.15 ? 'alta' : skill >= 0.05 ? 'media' : 'baixa';
}

function priorOf(p) {
  const c = emptyCounts();
  if (p) { p.E.forEach((x, i) => { c.E[i + 1] = x; }); p.N.forEach((x, i) => { c.N[i + 1] = x; }); }
  return c;
}

function forecast(boss, inf, prior, cfg, today) {
  const seen = inf.kills.reduce((s, k) => s + k.lo, 0);
  if (boss.kind !== 'tempo') return { forecast: null, why: 'mecanica' };
  const known = (prior?.events ?? 0) >= MIN_PRIOR_EVENTS && (prior.dates ?? Infinity) >= MIN_PRIOR_DATES;
  if (!known && seen < MIN_OWN_KILLS) return { forecast: null, why: 'sem-historico' };
  const all = toDays(inf, cfg.birth, today), n = all.open.length;
  const past = { startAge: 1, open: all.open.slice(0, n - 1), spans: all.spans.filter((s) => s.b < n - 1) };
  const { h } = fit(priorOf(prior), past.open.length ? [past] : []);
  let { age } = filter(past, h);
  const killedToday = all.spans.some((s) => s.a === n - 1);
  let open = all.open[n - 1];
  if (killedToday) { age = new Float64Array(MAX_AGE + 1); age[1] = 1; open = 1; }
  else if (all.spans.some((s) => s.b === n - 1)) { // morreu entre um dia anterior e hoje, sem data certa
    const after = filter({ ...all, startAge: 1 }, h).age;
    age = new Float64Array(MAX_AGE + 1);
    for (let a = 1; a <= MAX_AGE; a++) age[a - 1] = after[a];
    open = Math.min(1, Math.max(0, (dayStart(today + 1) - inf.cells.at(-1).to) / DAY)); // só o resto do dia, depois da leitura
  }
  const base = today + (killedToday ? 1 : 0);
  const { pmf } = nextKill(age, h, open);
  const p50 = shortest(pmf, 0.5), dates = (w) => w.map((d) => (d === null ? null : dayKey(base + d)));
  return { forecast: {
    today: killedToday ? 0 : round(pmf[0]),
    next3: round(pmf.slice(0, 3 - (base - today)).reduce((a, b) => a + b, 0)),
    p50: dates(p50), p80: dates(shortest(pmf, 0.8, p50[0] === null ? null : p50)),
    start: dayKey(base), curve: pmf.slice(0, 45).map((x) => round(x)),
    level: level(known ? prior.skill : undefined, (prior?.events ?? 0) + seen), skill: known ? prior.skill ?? null : null, ownKills: seen, priorEvents: prior?.events ?? 0,
  } };
}

/** Como cada dia de jogo foi coberto: lido, recuperado (sem leitura, mas exato), estimado, sem-dados ou aberto. */
function coverage(readings, infs, cfg, today) {
  const slots = readings.map((r) => snap(r.t));
  const out = [];
  for (let d = gameDay(cfg.birth); d <= today; d++) {
    const a = dayStart(d), b = dayStart(d + 1);
    const read = slots.some((t) => t >= b - 45 * MIN && t <= b + 30 * MIN);
    let unknown = false, blind = false;
    for (const { inf } of infs) for (const c of inf.cells) {
      const f = (Math.min(c.to, b) - Math.max(c.from, a)) / HOUR;
      if (f <= 0.5) continue;
      if (c.hi === Infinity) blind = true;
      else if (c.hi > 0 && (killDays(c)[0] !== killDays(c)[1] || (c.lo !== c.hi && c.to - c.from > HOUR))) unknown = true; // morte sem dia certo
    }
    const covered = slots.length ? Math.max(...slots) : -Infinity;
    const status = covered < b - 45 * MIN ? (d === today ? 'aberto' : 'sem-leitura') : blind ? 'sem-dados' : unknown ? 'estimado' : read ? 'lido' : 'recuperado';
    out.push({ day: dayKey(d), status });
  }
  return out;
}

/**
 * Períodos em que o Mac não rodou e o que a leitura seguinte permitiu concluir.
 * found: morreram com certeza. maybe: os números também permitem que não tenham morrido.
 */
function findGaps(readings, infs) {
  const ts = [...new Set(readings.map((r) => snap(r.t)))].sort((a, b) => a - b), out = [];
  const date = (t) => Math.floor((t + BRT) / DAY);
  for (let i = 1; i < ts.length; i++) {
    const from = ts[i - 1], to = ts[i], missed = date(to) - date(from) - 1, found = [], maybe = [];
    if (missed < 1) continue;
    for (const { boss, inf } of infs) {
      const total = inf.between.find((x) => x.from === from), who = { slug: boss.slug, name: boss.name };
      if (!total?.lo) { if (total?.hi > 0 && total.hi < Infinity) maybe.push(who); continue; }
      const inside = inf.kills.filter((k) => k.from < to && k.to > from).map((k) => ({ from: Math.max(from, k.from), to: Math.min(to, k.to), lo: k.lo, hi: k.hi }));
      const sum = (f) => inside.reduce((s, k) => s + k[f], 0);
      // o total entre as duas leituras é o que vale; as datas separadas só entram quando somam o mesmo
      const list = sum('lo') === total.lo && sum('hi') === total.hi ? inside : [{ ...total, from: inside[0]?.from ?? from, to: inside.at(-1)?.to ?? to }];
      for (const k of list) found.push({ ...who, lo: k.lo, hi: Number.isFinite(k.hi) ? k.hi : null, days: killDays(k).map(dayKey) });
    }
    found.sort((x, y) => x.days[1].localeCompare(y.days[1]) || x.days[0].localeCompare(y.days[0]));
    out.push({ from, to, missed, lost: to - from > 7 * DAY, found, maybe });
  }
  return out;
}

/**
 * readings: [{ t, b: { [slug]: [lastDay, lastWeek] } }] — boss ausente = 0/0.
 * cfg: { birth, mode, resetUtcHour?, sightings?: { [slug]: ms[] } }
 */
export function buildState({ readings, bosses, priors, cfg, now }) {
  const valid = readings.filter((r) => r.t <= now).sort((a, b) => a.t - b.t);
  const today = gameDay(now);
  const infs = bosses.map((boss) => {
    const rs = valid.map((r) => ({ t: r.t, day: r.b[boss.slug] ? r.b[boss.slug][0] : 0, week: r.b[boss.slug]?.[1] ?? 0 }));
    return { boss, inf: inferKills(rs, { ...cfg, sightings: cfg.sightings?.[boss.slug] }) };
  });
  const list = infs.map(({ boss, inf }) => {
    const kills = [];
    for (const k of inf.kills) {
      const days = killDays(k).map(dayKey), hi = Number.isFinite(k.hi) ? k.hi : null, prev = kills.at(-1);
      if (prev && days[0] === days[1] && prev.days[0] === days[0] && prev.days[1] === days[1]) { prev.lo += k.lo; prev.hi = prev.hi === null || hi === null ? null : prev.hi + hi; }
      else kills.push({ days, lo: k.lo, hi });
    }
    const last = kills.at(-1) ?? null;
    return { ...boss, kills, last, since: last ? today - gameDay(Date.parse(`${last.days[1]}T13:00:00Z`)) : null, ...forecast(boss, inf, priors[norm(boss.name)], cfg, today) };
  });
  const divergences = infs.flatMap(({ boss, inf }) => inf.divergences.map((d) => ({ slug: boss.slug, name: boss.name, ...d })));
  return { today: dayKey(today), lastReading: valid.at(-1)?.t ?? null, readings: valid.length, bosses: list, coverage: coverage(valid, infs, cfg, today), gaps: findGaps(valid, infs), divergences };
}

/** Confere previsões gravadas antes do resultado. Só entram as feitas na primeira hora do dia de jogo. */
export function score(forecasts, state) {
  const done = new Map(state.coverage.filter((c) => ['lido', 'recuperado'].includes(c.status)).map((c) => [c.day, new Set()]));
  for (const b of state.bosses) for (const k of b.kills) if (k.days[0] === k.days[1]) done.get(k.days[0])?.add(b.slug);
  let kills = 0, top10 = 0, days = 0, brier = 0, n = 0;
  for (const f of forecasts) {
    const y = done.get(f.day);
    if (!y || f.late) continue;
    days++;
    const rank = Object.entries(f.p).sort((a, b) => b[1] - a[1]);
    rank.forEach(([s, p], i) => { const hit = y.has(s) ? 1 : 0; kills += hit; if (i < 10) top10 += hit; brier += (p - hit) ** 2; n++; });
  }
  return { days, kills, top10, top10Rate: kills ? round(top10 / kills, 3) : null, brier: n ? round(brier / n, 4) : null };
}
