#!/usr/bin/env node
// Rotina das 9h50. Abre a página no Chrome, espera a extensão entregar a leitura, confere, grava e publica.
//   node run.mjs            roda se houver coleta pendente (é o que o launchd chama)
//   node run.mjs --force    coleta agora
//   node run.mjs --publish  só reenvia o que já está gravado
//   node run.mjs --rebuild  refaz as leituras a partir dos arquivos brutos (use depois de mudar a lista de bosses)
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync, spawnSync } from 'node:child_process';
import { ingest, isDue, merge, newNames, newNamesText, summary, toReading, validate } from './core.mjs';

const HOME = process.env.DIMENSIAN_HOME ?? path.join(os.homedir(), 'Library/Application Support/DimensianTracker');
const APP = new URL('../../', import.meta.url);
const EXT_ID = 'oflcnpgjhmhloamkcgfoghonndpigbdm';
const PORT = Number(process.env.DIMENSIAN_PORT ?? 48653), WORLD = { world: 48, name: 'Dimensian' };
const WAIT = Number(process.env.DIMENSIAN_WAIT ?? 90_000), WAIT_HUMAN = Number(process.env.DIMENSIAN_WAIT_HUMAN ?? 20 * 60_000);
const DATA = path.join(HOME, 'data'), RAW = path.join(HOME, 'raw'), PUB = path.join(DATA, 'published.json');
const flag = (f) => process.argv.includes(f);
const log = (...a) => console.log(new Date().toISOString(), ...a);
const json = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const save = (f, x) => { fs.writeFileSync(`${f}.tmp`, JSON.stringify(x)); fs.renameSync(`${f}.tmp`, f); };

function notify(text) {
  log('aviso:', text);
  if (process.platform === 'darwin') spawnSync('osascript', ['-e', 'on run a', '-e', 'display notification (item 1 of a) with title "Tracker do Dimensian" sound name "Glass"', '-e', 'end run', text]);
}

function openChrome() {
  const url = 'https://rubinot.com.br/killstats#coleta';
  const cmd = process.env.DIMENSIAN_OPEN;
  if (cmd) execFileSync(cmd, [url]); else execFileSync('open', ['-g', '-a', 'Google Chrome', url]);
}

/** Servidor local de vida curta. Só aceita a nossa extensão: uma página comum não consegue forjar o Origin. */
function collect() {
  return new Promise((resolve, reject) => {
    const id = Math.random().toString(36).slice(2);
    let timer, warned = false, touched = false;
    const finish = (fn, x) => { clearTimeout(timer); server.close(); server.closeAllConnections?.(); fn(x); };
    const arm = (ms, msg) => { clearTimeout(timer); timer = setTimeout(() => finish(reject, new Error(msg())), ms); };
    const server = http.createServer((req, res) => {
      const ok = (x) => { res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': `chrome-extension://${EXT_ID}`, 'access-control-allow-headers': 'content-type' }); res.end(JSON.stringify(x)); };
      const origin = req.headers.origin;
      if (origin && origin !== `chrome-extension://${EXT_ID}`) { res.writeHead(403); return res.end(); }
      if (req.method === 'OPTIONS') return ok({});
      if (req.method === 'GET' && req.url === '/job') { touched = true; return ok({ id, ...WORLD }); }
      if (req.method !== 'POST' || req.url !== '/report' || !origin) { res.writeHead(404); return res.end(); }
      let body = '';
      req.on('data', (c) => { body += c; if (body.length > 5e6) req.destroy(); });
      req.on('end', () => {
        let m; try { m = JSON.parse(body); } catch { res.writeHead(400); return res.end(); }
        if (m.type === 'reading' && m.id === id) { ok({ close: true }); return setTimeout(() => finish(resolve, m), 300); }
        ok({});
        if (m.type === 'challenge') {
          if (warned) return; // a página recarrega durante a verificação; o prazo conta da primeira vez
          warned = true;
          notify('O Cloudflare pediu uma verificação. Abra o Chrome na aba do Rubinot e confirme; a coleta continua sozinha.');
          arm(WAIT_HUMAN, () => 'A verificação do Cloudflare ficou sem resposta. Tento de novo no próximo horário.');
        } else if (m.type === 'error') setTimeout(() => finish(reject, new Error(m.message)), 300);
      });
    });
    server.on('error', reject);
    server.listen(PORT, '127.0.0.1', () => {
      arm(WAIT, () => (touched ? 'A página abriu, mas não entregou a leitura.' : 'A extensão não respondeu. Confira se "Coleta Dimensian" está ativa no Chrome.'));
      try { openChrome(); } catch (e) { finish(reject, new Error(`Não consegui abrir o Chrome: ${e.message}`)); }
    });
  });
}

const git = (...a) => execFileSync('git', ['-C', DATA, '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60_000 }).trim();
const tryGit = (...a) => { try { return git(...a); } catch { return null; } };
const FILES = ['published.json', 'vercel.json']; // a branch é pública: nada além disso sai do Mac
const clock = () => performance.timeOrigin + performance.now();
const olderThan = (f, ms) => { try { return clock() - fs.statSync(f).mtimeMs > ms; } catch { return false; } };

function commit() {
  const lock = path.join(DATA, '.git/index.lock');
  if (olderThan(lock, 10 * 60_000)) fs.rmSync(lock, { force: true }); // sobra de um git interrompido
  const files = FILES.filter((f) => fs.existsSync(path.join(DATA, f)));
  git('add', '--', ...files);
  if (git('diff', '--cached', '--name-only')) git('commit', '-q', '-m', `leitura ${new Date().toISOString().slice(0, 16)}Z`);
}

function publish() {
  commit();
  if (!git('remote')) return;
  const push = () => git('push', '-q', 'origin', 'HEAD:dimensian-data');
  try { push(); } catch (e) {
    // Outro lugar gravou na branch: junta as leituras dos dois e envia por cima. Nunca força.
    if (tryGit('fetch', '-q', 'origin', 'dimensian-data') === null) throw e;
    let theirs = {};
    try { theirs = JSON.parse(git('show', 'FETCH_HEAD:published.json')); } catch { /* de lá só vem o histórico do git */ }
    const ours = json(PUB);
    git('reset', '-q', 'FETCH_HEAD');
    tryGit('checkout', '-q', 'FETCH_HEAD', '--', 'vercel.json');
    save(PUB, merge(theirs, ours));
    commit();
    push();
  }
}

/** Há leitura gravada que ainda não chegou ao GitHub? Responde sem usar a rede. */
const unsent = () => !!tryGit('remote') && tryGit('rev-parse', '-q', '--verify', 'HEAD') !== null
  && (tryGit('rev-list', '--count', 'refs/remotes/origin/dimensian-data..HEAD') !== '0' || !!tryGit('diff', '--name-only', 'HEAD', '--', 'published.json'));

/** O arquivo publicado. Se estiver ilegível, volta para a última versão gravada no git. */
function loadPub() {
  const good = (x) => { if (!Array.isArray(x?.readings) || !Number.isFinite(x.birth)) throw new Error('formato'); return x; };
  try { return good(json(PUB)); } catch { /* tenta o git */ }
  try { const x = good(JSON.parse(git('show', 'HEAD:published.json'))); log('published.json ilegível; usei a última versão gravada no git'); return x; } catch { /* sem cópia */ }
  if (flag('--rebuild')) return json(new URL('data/dimensian/seed.json', APP));
  throw new Error('O arquivo de leituras está ilegível. Rode a rotina com --rebuild para refazer a partir dos arquivos brutos.');
}

function rebuild(pub, bosses) {
  const byTime = new Map(pub.readings.map((r) => [r.t, r]));
  for (const f of fs.existsSync(RAW) ? fs.readdirSync(RAW).filter((x) => x.endsWith('.json.gz')).sort() : []) {
    try {
      const { t, entries } = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(RAW, f))));
      byTime.set(t, toReading(entries, bosses, t).reading);
    } catch { log('arquivo bruto ilegível, ignorado:', f); }
  }
  return { ...pub, readings: [...byTime.values()].sort((a, b) => a.t - b.t) };
}

const NAMES = path.join(HOME, 'nomes.json'); // só neste Mac: todos os nomes que já apareceram com morte
/** Avisa de nome raro inédito. Na primeira vez, o que já está nos arquivos brutos conta como conhecido. */
function watchNames(entries, bosses) {
  let known = null;
  try { known = json(NAMES); } catch { /* primeira vez, ou arquivo ilegível */ }
  if (!Array.isArray(known)) {
    known = [];
    for (const f of fs.existsSync(RAW) ? fs.readdirSync(RAW).filter((x) => x.endsWith('.json.gz')) : []) {
      try { known.push(...JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(RAW, f)))).entries.filter((e) => e[2] > 0).map((e) => e[0])); } catch { /* ilegível */ }
    }
  }
  const fresh = known.length ? newNames(entries, bosses, known, json(new URL('data/dimensian/ignored.json', APP))) : [];
  save(NAMES, [...new Set([...known, ...entries.filter((e) => e[2] > 0).map((e) => e[0])])]);
  return newNamesText(fresh);
}

async function main() {
  const bosses = json(new URL('data/dimensian/bosses.json', APP)), priors = json(new URL('data/dimensian/priors.json', APP));
  const pub = loadPub();
  if (flag('--publish')) return publish();
  if (flag('--rebuild')) {
    const next = rebuild(pub, bosses);
    save(PUB, next);
    log('refeito com', next.readings.length, 'leituras');
    return publish();
  }
  if (!flag('--force') && !isDue(pub.readings, Date.now())) {
    log('nada pendente');
    if (unsent()) try { publish(); log('enviei o que tinha ficado para trás'); } catch (e) { log('ainda não consegui enviar:', e.stderr ?? e.message); }
    return;
  }

  const { t, entries } = await collect();
  const problem = validate(entries, pub.readings.filter((r) => r.t < t).at(-1), t);
  if (problem) throw new Error(`Leitura recusada. ${problem}`);
  let rare = null;
  try { rare = watchNames(entries, bosses); } catch (e) { log('não consegui conferir nomes novos:', e.message); }
  fs.mkdirSync(RAW, { recursive: true });
  fs.writeFileSync(path.join(RAW, `${new Date(t).toISOString().slice(0, 19).replace(/:/g, '')}Z.json.gz`), zlib.gzipSync(JSON.stringify({ t, entries })));
  const { reading, review } = toReading(entries, bosses, t);
  const out = ingest(pub, reading, { bosses, priors });
  save(PUB, { ...out.pub, review });
  notify(summary(out.state, reading));
  if (rare) notify(rare);
  if (out.state.divergences.some((d) => d.t > t - 3600_000)) log('divergências:', JSON.stringify(out.state.divergences));
  try { publish(); } catch (e) { log(e.stderr ?? e.message); notify('A leitura está salva no Mac, mas não consegui enviar para o site. Tento de novo na próxima.'); }
}

const LOCK = path.join(HOME, 'lock');
/** Uma rotina por vez. O número do processo pode ser reaproveitado depois de um desligamento, então trava velha não vale. */
function acquire() {
  for (let i = 0; i < 2; i++) {
    try { fs.writeFileSync(LOCK, String(process.pid), { flag: 'wx' }); return true; } catch (e) { if (e.code !== 'EEXIST') throw e; }
    let alive = false;
    try { const pid = Number(fs.readFileSync(LOCK, 'utf8')); alive = pid > 0 && process.kill(pid, 0); } catch { /* processo não existe mais */ }
    if (alive && !olderThan(LOCK, WAIT_HUMAN + 10 * 60_000)) return false;
    fs.rmSync(LOCK, { force: true });
  }
  return false;
}
try {
  if (!acquire()) { log('outra coleta em andamento'); process.exit(0); }
  try { await main(); } finally { fs.rmSync(LOCK, { force: true }); }
} catch (e) { log('ERRO', e.stack); notify(e.message); process.exitCode = 1; }
