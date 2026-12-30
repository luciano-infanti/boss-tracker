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
import { ingest, isDue, summary, toReading, validate } from './core.mjs';

const HOME = process.env.DIMENSIAN_HOME ?? path.join(os.homedir(), 'Library/Application Support/DimensianTracker');
const APP = new URL('../../', import.meta.url);
const EXT_ID = 'oflcnpgjhmhloamkcgfoghonndpigbdm';
const PORT = 48653, WORLD = { world: 48, name: 'Dimensian' };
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

const git = (...a) => execFileSync('git', ['-C', DATA, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60_000 }).trim();
function publish() {
  git('add', '-A');
  if (git('status', '--porcelain')) git('commit', '-q', '-m', `leitura ${new Date().toISOString().slice(0, 16)}Z`);
  if (!git('remote')) return;
  git('push', '-q', 'origin', 'HEAD:dimensian-data');
}

async function main() {
  const bosses = json(new URL('data/dimensian/bosses.json', APP)), priors = json(new URL('data/dimensian/priors.json', APP));
  let pub = json(PUB);
  if (flag('--publish')) return publish();
  if (flag('--rebuild')) {
    const seed = json(new URL('data/dimensian/seed.json', APP)), forecasts = pub.forecasts;
    pub = { ...pub, readings: seed.readings };
    for (const f of fs.readdirSync(RAW).filter((x) => x.endsWith('.json.gz')).sort()) {
      const { t, entries } = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(RAW, f))));
      pub.readings.push(toReading(entries, bosses, t).reading);
    }
    save(PUB, { ...pub, forecasts });
    log('refeito com', pub.readings.length, 'leituras');
    return publish();
  }
  if (!flag('--force') && !isDue(pub.readings, Date.now())) return log('nada pendente');

  const { t, entries } = await collect();
  const problem = validate(entries, pub.readings.at(-1), t);
  if (problem) throw new Error(`Leitura recusada. ${problem}`);
  fs.mkdirSync(RAW, { recursive: true });
  fs.writeFileSync(path.join(RAW, `${new Date(t).toISOString().slice(0, 19).replace(/:/g, '')}Z.json.gz`), zlib.gzipSync(JSON.stringify({ t, entries })));
  const { reading, review } = toReading(entries, bosses, t);
  const out = ingest(pub, reading, { bosses, priors });
  save(PUB, { ...out.pub, review });
  notify(summary(out.state, reading));
  if (out.state.divergences.some((d) => d.t > t - 3600_000)) log('divergências:', JSON.stringify(out.state.divergences));
  try { publish(); } catch (e) { log(e.stderr ?? e.message); notify('A leitura está salva no Mac, mas não consegui enviar para o site. Tento de novo na próxima.'); }
}

const LOCK = path.join(HOME, 'lock');
const running = () => { try { process.kill(Number(fs.readFileSync(LOCK, 'utf8')), 0); return true; } catch { return false; } };
try {
  if (running()) { log('outra coleta em andamento'); process.exit(0); }
  fs.writeFileSync(LOCK, String(process.pid));
  await main();
} catch (e) { log('ERRO', e.stack); notify(e.message); process.exitCode = 1; } finally { fs.rmSync(LOCK, { force: true }); }
