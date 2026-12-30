// install.sh e uninstall.sh em uma pasta pessoal descartável, com uname, launchctl e plutil de mentira.
// O git é o de verdade, mas o endereço do GitHub aponta para um repositório desta máquina.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { REPO, T, cleanEnv, freePort, page, request, sleep, start, tempDir, ORIGIN } from './test-support/sandbox.mjs';

const HTTPS = 'https://github.com/Dono-Teste/boss-tracker.git';
const sh = (f, body) => fs.writeFileSync(f, `#!/bin/sh\n${body}\n`, { mode: 0o755 });
const realGit = () => execFileSync('/bin/sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
const parts = ['lib/dimensian', 'collector/dimensian', 'data/dimensian'];

function mac(t, { url = HTTPS, remoteName = 'origin', system = 'Darwin' } = {}) {
  const root = tempDir(t, 'instalador '), bin = path.join(root, 'bin'), home = path.join(root, 'Users/fulana'), src = path.join(root, 'Meus Projetos/boss-tracker');
  const bare = path.join(root, 'remoto.git'), log = path.join(root, 'chamadas'), base = path.join(home, 'Library/Application Support/DimensianTracker');
  for (const d of [bin, home, src]) fs.mkdirSync(d, { recursive: true });
  for (const p of parts) fs.cpSync(path.join(REPO, p), path.join(src, p), { recursive: true });
  sh(path.join(bin, 'uname'), `echo ${system}`);
  sh(path.join(bin, 'launchctl'), `echo "launchctl $*" >> '${log}'`);
  sh(path.join(bin, 'plutil'), `echo "plutil $*" >> '${log}'; for f; do :; done; test -s "$f"`);
  sh(path.join(bin, 'osascript'), 'exit 0'); sh(path.join(bin, 'abrir'), 'exit 0'); sh(path.join(bin, 'sudo'), `echo sudo >> '${log}'; exit 1`);
  // "remote get-url" mostra o endereço como está; o resto é desviado para o repositório local e nunca sai da máquina.
  sh(path.join(bin, 'git'), `case "$*" in *get-url*) exec '${realGit()}' "$@";; esac\nexec '${realGit()}' -c "url.${bare}.insteadOf=${url}" -c protocol.https.allow=never -c protocol.ssh.allow=never "$@"`);
  const env = cleanEnv(home, { PATH: `${bin}:${path.dirname(process.execPath)}:${process.env.PATH}` });
  fs.writeFileSync(path.join(home, '.gitconfig'), '[user]\n\tname = Fulana de Tal\n\temail = fulana@pessoal.com\n');
  const git = (dir, ...a) => execFileSync(path.join(bin, 'git'), ['-C', dir, ...a], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git(root, 'init', '-q', '--bare', bare); git(src, 'init', '-q'); git(src, 'remote', 'add', remoteName, url);
  const m = {
    root, home, src, bare, base, bin, env, data: path.join(base, 'data'), plist: path.join(home, 'Library/LaunchAgents/com.dimensian.coleta.plist'), git,
    calls: () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n') : []),
    sh: (f) => start(t, '/bin/bash', [path.join(src, 'collector/dimensian', f)], { env, cwd: root }).done,
    pub: () => JSON.parse(fs.readFileSync(path.join(m.data, 'published.json'), 'utf8')),
    email: () => git(m.data, 'config', '--local', 'user.email'),
    /** Roda o programa instalado, na pasta padrão, como o launchd faria. */
    async collect(now, entries) {
      const port = await freePort(), clock = new URL('test-support/clock.mjs', import.meta.url).href;
      const r = start(t, process.execPath, [path.join(base, 'app/collector/dimensian/run.mjs')], { env: { ...env, FAKE_NOW: now, NODE_OPTIONS: `--import=${clock}`, DIMENSIAN_PORT: String(port), DIMENSIAN_OPEN: path.join(bin, 'abrir'), DIMENSIAN_WAIT: '10000' } });
      let job; for (let i = 0; i < 400 && !job; i++) { try { job = (await request(port)).json; } catch { await sleep(20); } }
      await request(port, { method: 'POST', url: '/report', origin: ORIGIN, body: JSON.stringify({ type: 'reading', id: job.id, t: T(now) + 20_000, entries }) });
      return r.done;
    },
  };
  return m;
}
const ok = async (m, f = 'install.sh') => { const r = await m.sh(f); assert.equal(r.code, 0, r.out); return r; };

describe('instalador', { concurrency: 4, skip: process.platform === 'win32' && 'só macOS e Linux' }, () => {
  test('instalação nova: programa, dados, rotina e uma coleta que funciona com o que foi instalado', async (t) => {
    const m = mac(t), r = await ok(m), uid = process.getuid();
    for (const f of ['collector/dimensian/run.mjs', 'collector/dimensian/extension/manifest.json', 'lib/dimensian/state.mjs', 'data/dimensian/bosses.json']) assert.ok(fs.existsSync(path.join(m.base, 'app', f)), f);
    assert.equal(fs.existsSync(path.join(m.base, 'app.new')), false);
    assert.deepEqual(m.pub(), JSON.parse(fs.readFileSync(path.join(REPO, 'data/dimensian/seed.json'), 'utf8')));
    assert.deepEqual(m.calls(), [`plutil -lint -s ${m.plist}`, `launchctl bootout gui/${uid}/com.dimensian.coleta`, `launchctl bootstrap gui/${uid} ${m.plist}`], 'nada de sudo');
    assert.ok(r.out.includes(`${m.base}/app/collector/dimensian/extension`));

    const x = fs.readFileSync(m.plist, 'utf8'), strings = [...x.matchAll(/<string>([^<]*)<\/string>/g)].map((k) => k[1]);
    assert.equal(strings[0], 'com.dimensian.coleta');
    assert.deepEqual(strings.slice(1, 5), ['/usr/bin/caffeinate', '-i', path.join(path.dirname(process.execPath), 'node'), `${m.base}/app/collector/dimensian/run.mjs`]);
    assert.deepEqual([...x.matchAll(/<key>Hour<\/key><integer>(\d+)<\/integer><key>Minute<\/key><integer>(\d+)</g)].map((k) => `${k[1]}h${k[2]}`), ['9h50', '9h53', '9h56', '10h20', '10h25']);
    assert.match(x, /<key>RunAtLoad<\/key><true\/>/);
    for (const tag of ['dict', 'array', 'string', 'key', 'plist']) assert.equal(x.match(new RegExp(`<${tag}[ >]`, 'g')).length, x.match(new RegExp(`</${tag}>`, 'g')).length, tag);

    const c = await m.collect('2026-12-31T09:50:03-03:00', page());
    assert.equal(c.code, 0, c.out); assert.doesNotMatch(c.out, /não consegui enviar/);
    assert.equal(m.git(m.bare, 'log', '--format=%an <%ae> %cn <%ce>', 'dimensian-data'), 'Coleta Dimensian <Dono-Teste@users.noreply.github.com> Coleta Dimensian <Dono-Teste@users.noreply.github.com>');
    assert.deepEqual(JSON.parse(m.git(m.bare, 'show', 'dimensian-data:vercel.json')), { git: { deploymentEnabled: false } });
    assert.doesNotMatch(m.git(m.bare, 'log', '-p', 'dimensian-data'), /fulana/i);
    assert.equal(m.git(m.root, 'config', '--global', 'user.email'), 'fulana@pessoal.com', 'o git da pessoa não muda');
  });

  test('reinstalar atualiza o programa e mantém leituras, brutos e registro', async (t) => {
    const m = mac(t); await ok(m); await m.collect('2026-12-31T09:50:03-03:00', page());
    fs.writeFileSync(path.join(m.base, 'coleta.log'), 'registro'); fs.writeFileSync(path.join(m.base, 'app/velho.txt'), 'x');
    m.git(m.data, 'config', 'user.email', 'fulana@pessoal.com'); // instalação antiga, com o e-mail pessoal
    const before = m.pub(), raws = fs.readdirSync(path.join(m.base, 'raw')), head = m.git(m.data, 'rev-parse', 'HEAD');
    fs.appendFileSync(path.join(m.src, 'collector/dimensian/run.mjs'), '// versão nova\n');
    await ok(m);
    assert.deepEqual(m.pub(), before); assert.deepEqual(fs.readdirSync(path.join(m.base, 'raw')), raws); assert.equal(raws.length, 1); assert.equal(m.git(m.data, 'rev-parse', 'HEAD'), head);
    assert.equal(fs.readFileSync(path.join(m.base, 'coleta.log'), 'utf8'), 'registro');
    assert.match(fs.readFileSync(path.join(m.base, 'app/collector/dimensian/run.mjs'), 'utf8'), /versão nova/); assert.equal(fs.existsSync(path.join(m.base, 'app/velho.txt')), false);
    assert.equal(m.email(), 'Dono-Teste@users.noreply.github.com');
    assert.equal(fs.readdirSync(path.dirname(m.plist)).length, 1);
  });

  test('em outro Mac, continua a partir das leituras já publicadas', async (t) => {
    const a = mac(t); await ok(a); await a.collect('2026-12-31T09:50:03-03:00', page());
    fs.rmSync(a.base, { recursive: true }); // Mac novo: a pasta não existe, o remoto sim
    await ok(a);
    assert.equal(a.pub().readings.length, 3); assert.equal(a.email(), 'Dono-Teste@users.noreply.github.com');
    const c = await a.collect('2027-01-01T09:50:03-03:00', page({}, { bump: 1 }));
    assert.doesNotMatch(c.out, /não consegui enviar/); assert.equal(a.git(a.bare, 'rev-list', '--count', 'dimensian-data'), '2');
  });

  test('instalar sem rede não recomeça do zero quando a branch de dados já existe', async (t) => {
    const m = mac(t); await ok(m); await m.collect('2026-12-31T09:50:03-03:00', page());
    fs.rmSync(m.base, { recursive: true }); fs.renameSync(m.bare, `${m.bare}.fora`);
    const r = await m.sh('install.sh'); fs.renameSync(`${m.bare}.fora`, m.bare);
    if (r.code) return; // recusar com um aviso também serve
    const c = await m.collect('2027-01-01T09:50:03-03:00', page({}, { bump: 1 }));
    assert.doesNotMatch(c.out, /não consegui enviar/, 'o histórico local não combina com o remoto e nenhum envio passa mais');
  });

  for (const [name, url, opt] of [['ssh', 'git@github.com:Dono-Teste/boss-tracker.git'], ['ssh://', 'ssh://git@github.com/Dono-Teste/boss-tracker.git'], ['https sem .git', 'https://github.com/Dono-Teste/boss-tracker'], ['https com token', 'https://fulana:segredo@github.com/Dono-Teste/boss-tracker.git'], ['chamado "github"', HTTPS, { remoteName: 'github' }]]) {
    test(`remoto ${name}: o autor dos commits é o endereço anônimo do dono`, async (t) => {
      const m = mac(t, { url, ...opt }); await ok(m);
      assert.equal(m.email(), 'Dono-Teste@users.noreply.github.com'); assert.equal(m.git(m.data, 'config', '--local', 'remote.origin.url'), url);
    });
  }

  test('remoto com apelido de ssh (duas contas no GitHub) também gera um endereço anônimo válido', async (t) => {
    const m = mac(t, { url: 'git@github-pessoal:Dono-Teste/boss-tracker.git' }); await ok(m);
    assert.match(m.email(), /^[\w-]+@users\.noreply\.github\.com$/);
  });

  test('fora do macOS ou sem remoto, para antes de criar qualquer coisa', async (t) => {
    const linux = mac(t, { system: 'Linux' }), r = await linux.sh('install.sh');
    assert.equal(r.code, 1); assert.match(r.out, /é para macOS/); assert.equal(fs.existsSync(path.join(linux.home, 'Library')), false);
    const none = mac(t); none.git(none.src, 'remote', 'remove', 'origin');
    assert.notEqual((await none.sh('install.sh')).code, 0); assert.equal(fs.existsSync(path.join(none.home, 'Library')), false);
  });

  test('desinstalar tira a rotina do launchd e mantém os dados; repetir não falha', async (t) => {
    const m = mac(t); await ok(m); await m.collect('2026-12-31T09:50:03-03:00', page());
    const before = m.pub(), n = m.calls().length;
    const r = await ok(m, 'uninstall.sh');
    assert.deepEqual(m.calls().slice(n), [`launchctl bootout gui/${process.getuid()}/com.dimensian.coleta`]);
    assert.equal(fs.existsSync(m.plist), false); assert.match(r.out, /Rotina removida/);
    assert.deepEqual(m.pub(), before); assert.equal(fs.readdirSync(path.join(m.base, 'raw')).length, 1);
    sh(path.join(m.bin, 'launchctl'), 'exit 3'); await ok(m, 'uninstall.sh');
    sh(path.join(m.bin, 'launchctl'), 'exit 0'); await ok(m); assert.deepEqual(m.pub(), before, 'reinstalar depois retoma os mesmos dados');
  });
});
