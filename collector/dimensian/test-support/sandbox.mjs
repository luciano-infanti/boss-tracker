// Um "Mac" descartável: pasta de dados, repositório remoto local e uma extensão de mentira que fala HTTP.
// Nada aqui usa a rede, o Chrome da pessoa, as notificações do sistema ou o git global.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const COLLECTOR = path.dirname(HERE);
export const REPO = path.resolve(COLLECTOR, '../..');
export const EXT_ID = 'oflcnpgjhmhloamkcgfoghonndpigbdm';
export const ORIGIN = `chrome-extension://${EXT_ID}`;
export const T = (s) => Date.parse(s);
export const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
export const bosses = readJson(path.join(REPO, 'data/dimensian/bosses.json'));
export const priors = readJson(path.join(REPO, 'data/dimensian/priors.json'));

export const freePort = () => new Promise((ok, no) => {
  const s = net.createServer().on('error', no).listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); });
});

/** Lista do tamanho da real, sem boss nenhum além dos pedidos: { 'Burster': [dia, semana] }. `bump` muda o total. */
export const page = (kills = {}, { bump = 0, size = 1100 } = {}) => [
  ...Array.from({ length: size }, (_, i) => [`Rat ${i}`, 5 + (i ? 0 : bump), 50]),
  ...Object.entries(kills).map(([n, [d, w]]) => [n, d, w]),
];
export const total = (entries) => entries.reduce((s, e) => s + e[1], 0);
/** Leitura já gravada. `b` usa slugs. */
export const reading = (t, b = {}, tot = 1) => ({ t: typeof t === 'string' ? T(t) : t, total: tot, b });

export function tempDir(t, name = 'coleta ') { // com espaço de propósito, como "Application Support"
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), name)));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  return dir;
}

const script = (f, body) => fs.writeFileSync(f, `#!/bin/sh\n${body}\n`, { mode: 0o755 });

export function cleanEnv(home, extra = {}) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(GIT_|NODE_|DIMENSIAN_|EMAIL$)/.test(k)));
  return { ...env, HOME: home, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', TZ: 'America/Sao_Paulo', ...extra };
}

/** Programas ainda vivos são encerrados no fim do teste, mesmo se ele falhar. */
export function start(t, cmd, args, opts) {
  const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], ...opts });
  let out = '';
  p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
  const done = new Promise((ok) => p.on('close', (code) => ok({ code, out })));
  t.after(async () => { if (p.exitCode === null && p.signalCode === null) { p.kill('SIGKILL'); await done; } });
  return { p, done, get out() { return out; } };
}

export function request(port, { method = 'GET', url = '/job', origin, body, headers = {} } = {}) {
  return new Promise((ok, no) => {
    const r = http.request({ host: '127.0.0.1', port, method, path: url, agent: false, headers: { ...(origin ? { origin } : {}), ...headers } }, (res) => {
      let text = ''; res.on('data', (d) => { text += d; });
      res.on('end', () => { let json; try { json = JSON.parse(text); } catch { json = null; } ok({ status: res.statusCode, headers: res.headers, text, json }); });
      res.on('error', no);
    });
    r.on('error', no); r.end(body);
  });
}

export async function sandbox(t, { readings = [], pub = {}, remote = true, port } = {}) {
  const root = tempDir(t), home = path.join(root, 'Dimensian Tracker'), data = path.join(home, 'data'), bin = path.join(root, 'bin');
  const bare = path.join(root, 'remoto.git'), userHome = path.join(root, 'pessoa'), opened = path.join(root, 'abertas');
  for (const d of [data, path.join(home, 'raw'), bin, userHome]) fs.mkdirSync(d, { recursive: true });
  const env = cleanEnv(userHome, { PATH: `${bin}:${process.env.PATH}` });
  const git = (dir, ...a) => execFileSync('git', ['-C', dir, ...a], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  script(path.join(bin, 'abrir'), `echo "$1" >> '${opened}'`);
  script(path.join(bin, 'osascript'), 'exit 0'); // no Mac de verdade, os testes não mostram notificação
  execFileSync('git', ['init', '-q', '--bare', bare], { env });
  git(data, 'init', '-q'); git(data, 'checkout', '-q', '--orphan', 'dimensian-data');
  git(data, 'config', 'user.name', 'Coleta Dimensian'); git(data, 'config', 'user.email', 'dono@users.noreply.github.com');
  if (remote) git(data, 'remote', 'add', 'origin', bare);
  const file = path.join(data, 'published.json');
  fs.writeFileSync(file, JSON.stringify({ birth: T('2026-12-23T13:00:00Z'), mode: 'rolling', sightings: {}, readings, ...pub }));
  port ??= await freePort();

  const box = {
    root, home, data, bin, bare, env, port, file, userHome, lock: path.join(home, 'lock'), raw: path.join(home, 'raw'),
    git: (...a) => git(data, ...a), remoteGit: (...a) => git(bare, ...a),
    pub: () => readJson(file),
    remotePub: () => JSON.parse(git(bare, 'show', 'dimensian-data:published.json')),
    commits: () => { try { return Number(git(bare, 'rev-list', '--count', 'dimensian-data')); } catch { return 0; } },
    raws: () => fs.readdirSync(box.raw).sort(),
    readRaw: (f) => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(box.raw, f)))),
    opened: () => (fs.existsSync(opened) ? fs.readFileSync(opened, 'utf8').trim().split('\n') : []),
    offline: () => box.git('remote', 'set-url', 'origin', path.join(root, 'fora-do-ar.git')),
    online: () => box.git('remote', 'set-url', 'origin', bare),
    /** Inicia run.mjs. `now` congela o ponto de partida do relógio. */
    start: (args = [], { now, wait = 8000, human = 8000, extra = {} } = {}) => start(t, process.execPath, [path.join(COLLECTOR, 'run.mjs'), ...args], {
      env: { ...env, DIMENSIAN_HOME: home, DIMENSIAN_OPEN: path.join(bin, 'abrir'), DIMENSIAN_PORT: String(box.port), DIMENSIAN_WAIT: String(wait), DIMENSIAN_WAIT_HUMAN: String(human),
        ...(now ? { FAKE_NOW: now, NODE_OPTIONS: `--import=${new URL('clock.mjs', import.meta.url).href}` } : {}), ...extra },
    }),
    run: (args, opts) => box.start(args, opts).done,
    /** Espera o servidor local e pega o pedido, como a extensão faz. */
    async job() {
      for (let i = 0; i < 400; i++) { try { return (await request(box.port)).json; } catch { await sleep(20); } }
      throw new Error('o servidor local não abriu');
    },
    report: (msg) => request(box.port, { method: 'POST', url: '/report', origin: ORIGIN, headers: { 'content-type': 'application/json' }, body: JSON.stringify(msg) }),
    /** Uma coleta completa em `now`, com a extensão entregando `entries`. */
    async collect(now, entries, args = [], opts = {}) {
      const r = box.start(args, { now, ...opts });
      const { id } = await box.job();
      await box.report({ type: 'reading', id, t: T(now) + 20_000, entries });
      return r.done;
    },
  };
  return box;
}

export const notices = (out) => out.split('\n').filter((l) => l.includes(' aviso: ')).map((l) => l.slice(l.indexOf('aviso: ') + 7));
