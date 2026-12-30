// Chromium de verdade com a extensão de verdade, contra um rubinot.com.br de mentira servido nesta máquina.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import https from 'node:https';
import { createRequire } from 'node:module';
import path from 'node:path';
import { COLLECTOR, sleep } from './sandbox.mjs';

const require = createRequire(import.meta.url);
function playwright() {
  for (const m of ['@playwright/test', 'playwright']) try { return require(m).chromium; } catch { /* tenta o próximo */ }
  return null;
}
const chromium = playwright();
/** Motivo para pular os testes de navegador, ou false. */
export const noBrowser = (() => {
  if (!chromium || !fs.existsSync(chromium.executablePath())) return 'sem Chromium do Playwright nesta máquina';
  try { execFileSync('openssl', ['version'], { stdio: 'ignore' }); } catch { return 'sem openssl nesta máquina'; }
  return false;
})();

export const HTML = '<title>Kill Statistics</title><select><option value=48>Dimensian</option></select>';
export const CHALLENGE = '<title>Just a moment...</title><form id=challenge-form></form><script>setTimeout(()=>location.reload(),700)</script>';
export const api = (entries) => ({ entries: entries.map(([race_name, creatures_killed_24h, creatures_killed_7d]) => ({ race_name, creatures_killed_24h, creatures_killed_7d })) });

/** `port`: porta do servidor da rotina. A extensão é a do repositório; só o número da porta muda na cópia. */
export async function browser(dir, port) {
  fs.mkdirSync(dir, { recursive: true });
  const key = path.join(dir, 'k.pem'), cert = path.join(dir, 'c.pem'), ext = path.join(dir, 'extension');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '2', '-subj', '/CN=rubinot.com.br'], { stdio: 'ignore' });
  fs.cpSync(path.join(COLLECTOR, 'extension'), ext, { recursive: true });
  const bg = path.join(ext, 'background.js'), src = fs.readFileSync(bg, 'utf8');
  if (!src.includes('127.0.0.1:48653')) throw new Error('a extensão não usa mais a porta 48653; ajuste o teste');
  fs.writeFileSync(bg, src.replace('127.0.0.1:48653', `127.0.0.1:${port}`));

  const site = { page: null, api: null, requests: [] };
  const server = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (q, r) => {
    if (q.url === '/favicon.ico') { r.writeHead(404); return r.end(); }
    site.requests.push(`${q.method} ${q.url}`);
    const x = (q.url.startsWith('/api/killstats') ? site.api : site.page)(q);
    const isText = typeof x.body === 'string';
    r.writeHead(x.status ?? 200, { 'content-type': isText ? 'text/html' : 'application/json' });
    r.end(isText ? x.body : JSON.stringify(x.body));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const ctx = await chromium.launchPersistentContext(path.join(dir, 'perfil'), {
    channel: 'chromium', headless: true, ignoreHTTPSErrors: true,
    // Qualquer outro endereço não resolve: o site verdadeiro nunca é contatado.
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--no-proxy-server',
      `--host-resolver-rules=MAP rubinot.com.br 127.0.0.1:${server.address().port}, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1`],
  });
  if (!ctx.serviceWorkers().length) await ctx.waitForEvent('serviceworker', { timeout: 10_000 });
  return {
    ctx, site,
    /** Faz o papel do comando `open`: assim que a rotina pede a página, abre em uma aba nova. */
    async follow(box, run) {
      let done = false; run.done.then(() => { done = true; });
      while (!box.opened().length && !done) await sleep(20);
      const tab = await ctx.newPage();
      const url = box.opened().at(-1);
      await tab.goto(url).catch(() => {});
      return tab;
    },
    async close() { await ctx.close(); server.closeAllConnections?.(); await new Promise((ok) => server.close(ok)); },
  };
}
