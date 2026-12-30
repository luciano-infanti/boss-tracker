// Compila o site uma vez numa cópia em .e2e/ (o .next do projeto não é tocado) e sobe um processo por cenário.
//
// O build deixa as páginas prontas com a semente. Cada cenário recebe uma cópia desse build, sem o cache de fetch, e
// regera as páginas com a revalidação sob demanda do próprio Next (ver `regenerate` em site.ts): `/` e `/previsoes`
// aqui, e cada página de boss quando um teste a abre.
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { MIN, dayStart, gameDay } from '../../../lib/dimensian/time.mjs';
import { build, expected, ROOT, type Scenario } from './fixtures';
import { FIXTURE_PORT, PORTS, WORK, regenerate } from './site';

const SITE = path.join(WORK, 'site');
const NEXT = path.join(ROOT, 'node_modules/next/dist/bin/next');
const env = (extra: Record<string, string>) => ({ ...process.env, NEXT_TELEMETRY_DISABLED: '1', NODE_ENV: 'production', NO_PROXY: `${process.env.NO_PROXY ?? ''},127.0.0.1,localhost`, no_proxy: `${process.env.no_proxy ?? ''},127.0.0.1,localhost`, ...extra }) as NodeJS.ProcessEnv;
const url = (name: string) => `http://127.0.0.1:${FIXTURE_PORT}/${name}.json`;

async function compile() {
  fs.rmSync(WORK, { recursive: true, force: true });
  fs.mkdirSync(SITE, { recursive: true });
  for (const f of ['app', 'components', 'lib', 'data', 'public', 'package.json', 'next.config.js', 'postcss.config.js', 'tailwind.config.js', 'tsconfig.json']) fs.cpSync(path.join(ROOT, f), path.join(SITE, f), { recursive: true });
  // sem fonte no build: as páginas geradas aqui usam a semente e são descartadas
  const log = path.join(WORK, 'build.log'), out = fs.openSync(log, 'w');
  const child = spawn(process.execPath, [NEXT, 'build'], { cwd: SITE, env: env({ DIMENSIAN_DATA_URL: 'http://127.0.0.1:9/' }), stdio: ['ignore', out, out] });
  const code = await new Promise((ok) => child.on('exit', ok));
  if (code) throw new Error(`next build falhou:\n${fs.readFileSync(log, 'utf8')}`);
}

async function ready(port: number, child: ChildProcess) {
  for (let i = 0; i < 300; i++) {
    if (child.exitCode !== null) throw new Error(`o site na porta ${port} não subiu (a porta está em uso?)`);
    try { await fetch(`http://localhost:${port}/robots-e2e`); return; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  throw new Error(`o site na porta ${port} não respondeu`);
}

export default async function setup() {
  // não atravessa a virada do dia de jogo no meio da suíte
  const left = dayStart(gameDay(Date.now()) + 1) - Date.now();
  if (left < 4 * MIN) await new Promise((r) => setTimeout(r, left + 1000));

  const compiling = compile();
  const real = Date.now(), all = build(real), names = Object.keys(all) as Scenario[];
  const down = new Set<string>(['fora-do-ar']);
  const server = http.createServer((q, s) => {
    const [, name, cmd] = /^\/([\w-]+)(?:\.json|\/(up|down))$/.exec(q.url ?? '') ?? [];
    if (cmd) { if (cmd === 'down') down.add(name); else down.delete(name); return s.end('ok'); }
    const f = all[name as Scenario];
    if (!f || down.has(name)) { s.statusCode = 503; return s.end('fora do ar'); }
    s.setHeader('content-type', 'application/json');
    s.end(f.body);
  });
  await new Promise<void>((ok, fail) => server.once('error', fail).listen(FIXTURE_PORT, '127.0.0.1', ok));

  await compiling;
  const children: ChildProcess[] = [];
  const stop = async () => {
    server.close(); server.closeAllConnections();
    await Promise.all(children.map((c) => c.exitCode !== null || c.signalCode !== null || new Promise((ok) => { c.once('exit', ok); c.kill('SIGTERM'); })));
    for (const d of ['site', ...names]) fs.rmSync(path.join(WORK, d), { recursive: true, force: true }); // ficam só os logs e os estados esperados
  };
  try {
    await Promise.all(names.map(async (name) => {
      const f = all[name], dir = path.join(WORK, name);
      fs.writeFileSync(path.join(WORK, `${name}.expected.json`), JSON.stringify(expected(f.pub, f.now)));
      fs.mkdirSync(dir);
      fs.cpSync(path.join(SITE, '.next'), path.join(dir, '.next'), { recursive: true, filter: (p) => !/\.next[\\/](cache|trace|types|diagnostics)/.test(p) });
      for (const x of ['package.json', 'next.config.js']) fs.copyFileSync(path.join(SITE, x), path.join(dir, x));
      fs.cpSync(path.join(SITE, 'public'), path.join(dir, 'public'), { recursive: true });
      const log = fs.openSync(path.join(WORK, `${name}.log`), 'w');
      const child = spawn(process.execPath, ['--require', path.join(__dirname, 'clock.cjs'), NEXT, 'start', '-p', String(PORTS[name])], {
        cwd: dir, stdio: ['ignore', log, log],
        env: env({ DIMENSIAN_DATA_URL: url(name), E2E_CLOCK_OFFSET: String(f.real ? 0 : f.now - real) }),
      });
      children.push(child);
      await ready(PORTS[name], child);
      for (const p of ['/', '/previsoes']) {
        const status = await regenerate(name, p);
        if (status !== 200 && !['incompleta', 'quebrada', 'fora-do-ar'].includes(name)) // nesses, recusar e manter a página do build também vale
          throw new Error(`${name}${p} respondeu ${status}; veja .e2e/${name}.log`);
      }
    }));
  } catch (e) { await stop(); throw e; }
  return stop;
}
