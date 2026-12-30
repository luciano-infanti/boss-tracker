// Integridade dos dados: lista de bosses, imagens, histórico, base das previsões e leitura inicial.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { norm } from '../../lib/dimensian/infer.mjs';
import { buildState } from '../../lib/dimensian/state.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const json = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const bosses = json('data/dimensian/bosses.json');
const priors = json('data/dimensian/priors.json');
const seed = json('data/dimensian/seed.json');
const history = json('data/history.json');
const IMAGES = path.join(ROOT, 'public/dimensian/bosses');
const sha = (x) => createHash('sha256').update(x).digest('hex');
const names = (b) => [b.name, ...(b.aliases ?? [])];

// Commit que ainda tem o export original do banco antigo (10.176 linhas), e o resumo dele já conferido.
const EXPORT = '7e68e2b:supabase_export.json';
const HISTORY_SHA = 'd597b64dbfc4b706b7521d9680d1c6863b558755149757521a893473a9784235';
const historyLines = () => Object.entries(history).flatMap(([w, bs]) => Object.entries(bs).flatMap(([b, ds]) => ds.map((d) => `${w}|${b}|${d}`))).sort();

test('a lista tem 85 bosses com os campos obrigatórios', () => {
  assert.equal(bosses.length, 85);
  for (const b of bosses) {
    assert.ok(b.name && b.name === b.name.trim(), `nome inválido: ${JSON.stringify(b.name)}`);
  }
});

test('slugs são únicos e servem em URL', () => {
  assert.equal(new Set(bosses.map((b) => b.slug)).size, bosses.length);
  for (const b of bosses) assert.match(b.slug, /^[a-z0-9]+(-[a-z0-9]+)*$/);
});

test('nenhum nome ou apelido aponta para dois bosses', () => {
  const owner = new Map();
  for (const b of bosses) for (const n of names(b).map(norm)) {
    assert.ok(!owner.has(n), `"${n}" está em ${owner.get(n)} e ${b.name}`);
    owner.set(n, b.name);
  }
});

test('cada boss tem um GIF íntegro e não há imagem sobrando', () => {
  const used = new Set();
  for (const b of bosses) {
    assert.equal(b.image, `/dimensian/bosses/${b.slug}.gif`);
    const gif = fs.readFileSync(path.join(ROOT, 'public', b.image));
    assert.match(gif.subarray(0, 6).toString('latin1'), /^GIF8[79]a$/, b.name);
    assert.ok(gif.length > 200, `${b.name}: ${gif.length} bytes`);
    assert.equal(gif.at(-1), 0x3b, `${b.name}: GIF cortado`);
    const [w, h] = [gif.readUInt16LE(6), gif.readUInt16LE(8)];
    assert.ok(w >= 16 && h >= 16 && w <= 128 && h <= 128, `${b.name}: ${w}x${h}`);
    used.add(path.basename(b.image));
  }
  assert.deepEqual(fs.readdirSync(IMAGES).filter((f) => !used.has(f)), []);
});

test('imagens iguais só entre bosses que usam o mesmo visual no jogo', () => {
  const groups = Map.groupBy(bosses, (b) => sha(fs.readFileSync(path.join(ROOT, 'public', b.image))));
  const same = [...groups.values()].filter((g) => g.length > 1).map((g) => g.map((b) => b.slug).sort()).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  assert.deepEqual(same, [
    ['arachir-the-ancient-one', 'diblis-the-fair', 'sir-valorcrest', 'zevelon-duskbringer'],
    ['elvira-hammerthrust', 'foreman-kneebiter'],
    ['grandfather-tridian', 'tzumrah-the-dazzler'],
  ]);
});

test('links da wiki são válidos, únicos e batem com o nome', () => {
  const plain = (s) => norm(s.replace(/_/g, ' ').replace(/\s*\(.*\)$/, ''));
  for (const b of bosses) {
    const u = new URL(b.wiki);
    assert.equal(u.origin, 'https://www.tibiawiki.com.br');
    assert.ok(!/\s/.test(b.wiki), b.wiki);
    assert.equal(plain(decodeURIComponent(u.pathname.replace('/wiki/', ''))), plain(b.name));
  }
  assert.equal(new Set(bosses.map((b) => b.wiki)).size, bosses.length);
});

test('tudo que está na leitura inicial existe na lista de bosses', () => {
  const slugs = new Set(bosses.map((b) => b.slug));
  assert.ok(seed.readings.length > 0);
  for (const r of seed.readings) for (const [s, v] of Object.entries(r.b)) {
    assert.ok(slugs.has(s), s);
    const [day, week] = v; // day null = coluna não anotada na leitura manual
    assert.ok(v.length === 2 && Number.isInteger(week) && week > 0 && (day === null || (Number.isInteger(day) && day >= 0 && day <= week)), `${s}: ${JSON.stringify(v)}`);
  }
  for (const [s, ts] of Object.entries(seed.sightings)) {
    assert.ok(slugs.has(s), s);
    assert.ok(ts.every((t) => t > seed.birth), `${s}: visto antes do mundo existir`);
  }
});

test('nomes como o RubinOT escreve são reconhecidos sem diferenciar maiúsculas', () => {
  const by = new Map(bosses.flatMap((b) => names(b).map((n) => [norm(n), b.slug])));
  for (const [raw, slug] of [['Arachir The Ancient One', 'arachir-the-ancient-one'], ['Yaga The Crone', 'yaga-the-crone'], ['Zulazza The Corruptor', 'zulazza-the-corruptor'], ['Weakened Shlorg', 'shlorg'], ['Gaz’haragoth', 'gazharagoth']]) {
    assert.equal(by.get(norm(raw)), slug, raw);
  }
});

test('o histórico não mudou: 10.176 mortes em 14 mundos, sem repetição e com datas válidas', () => {
  const lines = historyLines();
  assert.equal(Object.keys(history).length, 14);
  assert.equal(lines.length, 10176);
  assert.equal(new Set(lines).size, lines.length);
  for (const l of lines) {
    const d = l.split('|')[2];
    assert.equal(new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10), d);
    assert.ok(d >= '2025-11-04' && d <= '2026-02-24', l);
  }
  assert.equal(sha(lines.join('\n')), HISTORY_SHA);
});

test('o histórico é igual ao export original do banco antigo', (t) => {
  let raw;
  try { raw = execFileSync('git', ['show', EXPORT], { cwd: ROOT, maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] }); }
  catch { return t.skip('este clone não tem o commit com o export'); }
  const lines = JSON.parse(raw).tables.kill_history.data.map((r) => `${r.world}|${r.boss_name}|${r.date.split('/').reverse().join('-')}`).sort();
  assert.deepEqual(historyLines(), lines);
});

/** Roda o script de verdade em uma cópia, para não tocar nos arquivos do projeto. */
let cached;
function rebuilt() {
  if (cached) return cached;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'priors-'));
  try {
    for (const p of ['lib/dimensian', 'scripts/dimensian', 'data']) fs.cpSync(path.join(ROOT, p), path.join(dir, p), { recursive: true });
    execFileSync(process.execPath, ['scripts/dimensian/build-priors.mjs'], { cwd: dir, stdio: 'pipe' });
    return (cached = fs.readFileSync(path.join(dir, 'data/dimensian/priors.json'), 'utf8'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

test('priors.json tem os mesmos números que o script gera hoje', () => {
  assert.deepEqual(JSON.parse(rebuilt()), priors);
});

test('priors.json é idêntico byte a byte ao que o script gera', () => {
  assert.equal(rebuilt(), fs.readFileSync(path.join(ROOT, 'data/dimensian/priors.json'), 'utf8'));
});

test('a base das previsões é coerente: mortes nunca passam dos dias observados', () => {
  const known = new Set(bosses.map((b) => norm(b.name)));
  for (const [b, p] of Object.entries(priors)) {
    assert.ok(known.has(b), b);
    assert.ok(p.E.length === 120 && p.N.length === 120, b);
    p.E.forEach((e, i) => assert.ok(e >= 0 && e <= p.N[i] + 0.011, `${b}, idade ${i + 1}: ${e} > ${p.N[i]}`));
  }
});

test('dias sem coleta não inventam mortes para bosses raros', () => {
  for (const [b, p] of Object.entries(priors)) {
    const extra = p.E.reduce((x, y) => x + y, 0) - p.events;
    assert.ok(extra < 0.1 * p.events + 1, `${b}: ${p.events} mortes viraram ${(p.events + extra).toFixed(1)}`);
  }
});

test('boss previsto por tempo tem mortes em datas variadas, não um evento repetido em vários mundos', () => {
  const start = buildState({ readings: [], bosses, priors, cfg: { birth: seed.birth, mode: seed.mode }, now: seed.birth + 1 });
  const predicted = new Set(start.bosses.filter((b) => b.forecast).map((b) => b.slug));
  assert.equal(predicted.size, 61);
  for (const b of bosses.filter((x) => predicted.has(x.slug))) {
    const dates = new Set(Object.values(history).flatMap((w) => Object.entries(w).filter(([n]) => norm(n) === norm(b.name)).flatMap(([, d]) => d)));
    assert.ok(dates.size >= 5, `${b.name}: ${dates.size} datas`);
  }
});

test('os horários vistos na largada combinam com a leitura real das 9h50 de 30/12', () => {
  // Oodok ainda estava em "Last Day": morreu depois das 9h45 de 29/12
  const later = { t: Date.parse('2026-12-30T12:50:05Z'), b: { ...seed.readings.at(-1).b, 'dire-penguin': [0, 1] } };
  const s = buildState({ readings: [...seed.readings, later], bosses, priors, cfg: { birth: seed.birth, mode: seed.mode, sightings: seed.sightings }, now: later.t });
  assert.deepEqual(s.divergences, []);
  for (const slug of ['oodok-witchmaster']) assert.deepEqual(s.bosses.find((b) => b.slug === slug).last.days, ['2026-12-29', '2026-12-29'], slug);
});

test('os bosses que Luciano tirou não voltam, e o aviso de nome novo não fala deles', () => {
  const ignored = new Set(json('data/dimensian/ignored.json').map(norm)), listed = new Set(bosses.flatMap(names).map(norm));
  for (const n of ['Burster', 'Dreadful Disruptor', 'Mahatheb', 'Crustacea Gigantica', 'Yakchal', 'The Hungerer', 'The Manhunter', 'The Mean Masher', 'Horestis', 'Raging Mage', 'Groam', 'Anmothra', 'Chikhaton', 'Irahsae', 'Phrodomo', 'Teneshpar', 'Albino Dragon', 'Undead Cavebear', 'Apprentice Sheng', 'Munster', 'Rottie the Rotworm', 'Teleskor']) {
    assert.ok(!listed.has(norm(n)), n); assert.ok(ignored.has(norm(n)), n);
  }
  for (const n of listed) assert.ok(!ignored.has(n), n);
});

test('Zulazza e Chizzoron: mesma raid, mesma previsão, e no histórico sempre morreram juntos', () => {
  const of = (n) => Object.entries(history).flatMap(([w, o]) => Object.entries(o).filter(([k]) => norm(k) === norm(n)).flatMap(([, d]) => d.map((x) => w + x))).sort();
  assert.deepEqual(of('Zulazza the Corruptor'), of('Chizzoron the Distorter'));
  assert.deepEqual(bosses.filter((b) => b.raid).map((b) => b.name), ['Chizzoron the Distorter', 'Zulazza the Corruptor']);
});

test('nunca visto no RubinOT: só quem não tem morte nenhuma no histórico', () => {
  const s = buildState({ readings: [], bosses, priors, cfg: { birth: seed.birth, mode: seed.mode }, now: seed.birth + 1 });
  const old = new Set(Object.values(history).flatMap((w) => Object.keys(w)).map(norm));
  assert.deepEqual(s.bosses.filter((b) => b.why === 'nunca-visto').map((b) => b.name), bosses.filter((b) => !old.has(norm(b.name))).map((b) => b.name));
});
