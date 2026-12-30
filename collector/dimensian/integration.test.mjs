// A rotina inteira, rodando como processo separado. Primeiro com uma extensão de mentira (rápido, relógio controlado),
// depois com o Chromium e a extensão de verdade.
import test, { after, before, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { buildState } from '../../lib/dimensian/state.mjs';
import { DAY, HOUR } from '../../lib/dimensian/time.mjs';
import { COLLECTOR, EXT_ID, ORIGIN, T, bosses, freePort, notices, page, priors, reading, request, sandbox, sleep, total } from './test-support/sandbox.mjs';
import { CHALLENGE, HTML, api, browser, noBrowser } from './test-support/browser.mjs';

/** O que o site mostraria com o arquivo publicado (mesma conta de lib/dimensian/load.ts). */
const site = (pub, now) => buildState({ readings: pub.readings, bosses, priors, now: T(now), cfg: { birth: pub.birth, mode: pub.mode, sightings: pub.sightings } });
const boss = (state, slug) => state.bosses.find((b) => b.slug === slug);
/** Leituras das 9h50 nos dias pedidos de janeiro de 2027. */
const daily = (from, to, b = {}) => Array.from({ length: to - from + 1 }, (_, i) => reading(`2027-01-${String(from + i).padStart(2, '0')}T09:50:20-03:00`, b, i + 1));
const NOW = '2027-01-10T09:50:03-03:00';
const WEEK = { readings: daily(3, 9) };
const intact = (box, before) => { assert.equal(fs.readFileSync(box.file, 'utf8'), before); assert.deepEqual(box.raws(), []); assert.equal(fs.existsSync(box.lock), false); };
const read = (box) => fs.readFileSync(box.file, 'utf8');

describe('rotina', { concurrency: 4 }, () => {
  test('caminho feliz: grava o bruto, atualiza, envia, e o site mostra a morte no dia certo', async (t) => {
    const box = await sandbox(t, WEEK), entries = page({ Hatebreeder: [1, 1], 'Criatura Nova': [1, 1] });
    const r = await box.collect(NOW, entries);
    assert.equal(r.code, 0, r.out);
    assert.deepEqual(notices(r.out), ['Mortos em 09/01: Hatebreeder.']);
    assert.deepEqual(box.opened(), ['https://rubinot.com.br/killstats#coleta']);
    assert.deepEqual(box.readRaw(box.raws()[0]).entries, entries);
    assert.deepEqual(box.remotePub(), box.pub());
    assert.equal(box.commits(), 1);
    const pub = box.remotePub();
    assert.equal(pub.readings.at(-1).total, total(entries));
    assert.deepEqual(pub.review, [['Criatura Nova', 1, 1]]);
    assert.equal(pub.forecasts.at(-1).day, '2027-01-10');
    const s = site(pub, NOW.replace('09:50', '09:58'));
    assert.deepEqual(boss(s, 'hatebreeder').kills, [{ days: ['2027-01-09', '2027-01-09'], lo: 1, hi: 1 }]);
    assert.equal(s.lastReading, pub.readings.at(-1).t);
    assert.equal(fs.existsSync(box.lock), false);
  });

  test('nome raro inédito: avisa uma vez, e na primeira coleta não avisa de nada', async (t) => {
    const box = await sandbox(t, WEEK);
    const first = await box.collect(NOW, page({ 'Criatura Velha': [1, 1] }));
    assert.equal(notices(first.out).length, 1, first.out);
    const second = await box.collect('2027-01-11T09:50:03-03:00', page({ 'Criatura Velha': [1, 1], 'Criatura Nova': [1, 1], Burster: [1, 1], Hatebreeder: [1, 1] }));
    assert.match(notices(second.out)[1], /^Nome raro novo no Dimensian: Criatura Nova\./);
    const third = await box.collect('2027-01-12T09:50:03-03:00', page({ 'Criatura Nova': [1, 2], Hatebreeder: [0, 1] }));
    assert.equal(notices(third.out).length, 1, third.out);
  });

  test('nada pendente: não abre o Chrome nem mexe em nada', async (t) => {
    const box = await sandbox(t, { readings: daily(3, 10) }), before = read(box);
    const r = await box.run([], { now: '2027-01-10T09:53:00-03:00' });
    assert.equal(r.code, 0); assert.match(r.out, /nada pendente/);
    assert.deepEqual(box.opened(), []); assert.equal(box.commits(), 0);
    intact(box, before);
  });

  test('--force coleta mesmo sem nada pendente', async (t) => {
    const box = await sandbox(t, { readings: daily(3, 10) });
    const r = await box.collect('2027-01-10T15:00:00-03:00', page(), ['--force']);
    assert.equal(r.code, 0, r.out); assert.equal(box.pub().readings.length, 9);
  });

  test('perto da meia-noite e das 10h a coleta não se repete nem se perde', async (t) => {
    const last = (at) => ({ readings: [...daily(3, 9), reading(at, {}, 99)] });
    const idle = async (readAt, now) => { const box = await sandbox(t, last(readAt)); const r = await box.run([], { now }); assert.match(r.out, /nada pendente/, `${readAt} às ${now}`); };
    const due = async (readAt, now) => { const box = await sandbox(t, last(readAt)); const r = await box.collect(now, page()); assert.equal(r.code, 0, r.out); assert.equal(box.pub().readings.length, 9); return { box, r }; };
    await Promise.all([
      idle('2027-01-10T10:20:10-03:00', '2027-01-10T20:59:59-03:00'), // véspera da meia-noite em UTC
      idle('2027-01-10T10:20:10-03:00', '2027-01-10T21:00:01-03:00'),
      idle('2027-01-10T10:20:10-03:00', '2027-01-10T23:59:59-03:00'),
      idle('2027-01-10T10:20:10-03:00', '2027-01-11T00:00:01-03:00'),
      idle('2027-01-10T10:20:10-03:00', '2027-01-11T09:49:59-03:00'),
      idle('2027-01-10T09:50:10-03:00', '2027-01-10T10:00:00-03:00'),
      due('2027-01-09T10:20:10-03:00', '2027-01-10T09:50:00-03:00'),
      idle('2027-01-10T09:50:10-03:00', '2027-01-10T10:20:00-03:00'), // às 10h20 só tenta de novo se a das 9h50 falhou
      idle('2027-01-10T09:50:10-03:00', '2027-01-11T00:00:30-03:00'),
      due('2027-01-09T09:50:10-03:00', '2027-01-10T10:20:00-03:00'),
    ]);
  });

  test('leituras às 9h59 e às 10h01 contam para o dia que está fechando', async (t) => {
    for (const at of ['09:59:00', '10:01:00']) {
      const box = await sandbox(t, WEEK), r = await box.collect(`2027-01-10T${at}-03:00`, page({ Hatebreeder: [1, 1] }));
      assert.deepEqual(notices(r.out), ['Mortos em 09/01: Hatebreeder.'], at);
      assert.equal(box.pub().forecasts.at(-1).day, '2027-01-10', at);
      assert.equal(box.pub().forecasts.at(-1).late, undefined, at);
    }
  });

  test('às 10h20 o aviso fala do dia que acabou de fechar', async (t) => {
    const box = await sandbox(t, { readings: [...daily(3, 9), reading('2027-01-10T09:50:20-03:00', { hatebreeder: [1, 1] }, 9)] });
    const r = await box.collect('2027-01-10T10:20:03-03:00', page({ Hatebreeder: [1, 1] }), ['--force']);
    assert.deepEqual(notices(r.out), ['Mortos em 09/01: Hatebreeder.']);
  });

  test('duas rotinas ao mesmo tempo: a segunda sai sem atrapalhar', async (t) => {
    const box = await sandbox(t, WEEK), a = box.start([], { now: NOW });
    const { id } = await box.job();
    const b = await box.run(['--force'], { now: NOW });
    assert.equal(b.code, 0); assert.match(b.out, /outra coleta em andamento/);
    assert.equal(fs.readFileSync(box.lock, 'utf8'), String(a.p.pid));
    await box.report({ type: 'reading', id, t: T(NOW), entries: page() });
    assert.equal((await a.done).code, 0);
    assert.equal(box.opened().length, 1); assert.equal(box.commits(), 1); assert.equal(fs.existsSync(box.lock), false);
  });

  test('trava de um processo que já morreu não impede a coleta', async (t) => {
    const box = await sandbox(t, WEEK);
    const killed = box.start([], { now: NOW }); await box.job(); killed.p.kill('SIGKILL'); await killed.done;
    assert.equal(fs.existsSync(box.lock), true);
    const r = await box.collect(NOW, page());
    assert.equal(r.code, 0, r.out); assert.equal(fs.existsSync(box.lock), false);
  });

  for (const [name, content] of [['com o número de um processo alheio (reaproveitado após reiniciar o Mac)', String(process.pid)], ['vazia (queda de energia)', '']]) {
    test(`trava antiga ${name} não impede a coleta`, async (t) => {
      const box = await sandbox(t, { readings: daily(3, 10) });
      fs.writeFileSync(box.lock, content);
      const old = new Date(Date.now() - 2 * DAY); fs.utimesSync(box.lock, old, old);
      const r = await box.run([], { now: '2027-01-10T09:53:00-03:00' });
      assert.match(r.out, /nada pendente/);
    });
  }

  test('--publish envia o que ficou pendente, sem abrir o Chrome', async (t) => {
    const box = await sandbox(t, WEEK);
    box.offline(); await box.collect(NOW, page()); assert.equal(box.commits(), 0);
    box.online();
    const r = await box.run(['--publish'], { now: NOW });
    assert.equal(r.code, 0, r.out); assert.deepEqual(box.remotePub(), box.pub()); assert.equal(box.opened().length, 1);
    assert.equal((await box.run(['--publish'], { now: NOW })).code, 0, 'repetir não falha'); assert.equal(box.commits(), 1);
  });

  test('--rebuild refaz as leituras pelos arquivos brutos e mantém as previsões gravadas', async (t) => {
    const box = await sandbox(t);
    await box.collect('2027-01-10T09:50:03-03:00', page({ Hatebreeder: [1, 1] }));
    await box.collect('2027-01-11T09:50:03-03:00', page({ Hatebreeder: [0, 1] }, { bump: 5 }));
    const good = box.pub();
    fs.writeFileSync(box.file, JSON.stringify({ ...good, readings: good.readings.map((r) => ({ ...r, b: {} })) }));
    const r = await box.run(['--rebuild'], { now: '2027-01-11T12:00:00-03:00' });
    assert.equal(r.code, 0, r.out);
    assert.deepEqual(box.pub().readings.slice(-2), good.readings);
    assert.deepEqual(box.pub().forecasts, good.forecasts);
    assert.deepEqual(box.remotePub(), box.pub());
  });

  test('--rebuild não apaga leituras publicadas que não têm arquivo bruto neste Mac', async (t) => {
    const box = await sandbox(t, WEEK); // como em um Mac novo, onde o instalador clonou a branch de dados
    await box.run(['--rebuild'], { now: NOW });
    const kept = new Set(box.pub().readings.map((r) => r.t));
    assert.deepEqual(WEEK.readings.filter((r) => !kept.has(r.t)).map((r) => new Date(r.t).toISOString()), []);
  });

  test('leitura quebrada, zerada ou congelada é recusada e não altera nada', async (t) => {
    const bad = { vazia: [], 'cortada em 300': page({}, { size: 300 }), 'sem números': page().map(([n]) => [n, null, null]), 'texto no lugar de número': page().map(([n, d, w]) => [n, String(d), w]), zerada: page().map(([n, , w]) => [n, 0, w]) };
    const why = { vazia: /só 0 criaturas/, 'cortada em 300': /só 300 criaturas/, 'sem números': /mudou de formato/, 'texto no lugar de número': /mudou de formato/, zerada: /toda zerada/ };
    for (const [k, entries] of Object.entries(bad)) {
      const box = await sandbox(t, WEEK), before = read(box), r = await box.collect(NOW, entries);
      assert.equal(r.code, 1, k); assert.match(notices(r.out)[0], why[k], k); assert.equal(box.commits(), 0, k); intact(box, before);
    }
    const box = await sandbox(t, { readings: [...daily(3, 8), reading('2027-01-09T09:50:20-03:00', {}, total(page()))] }), before = read(box);
    const r = await box.collect(NOW, page());
    assert.equal(r.code, 1); assert.match(notices(r.out)[0], /congelada/); intact(box, before);
    // depois de recusar, a tentativa das 9h53 ainda está pendente e aproveita a página já boa
    assert.equal((await box.collect('2027-01-10T09:53:00-03:00', page({}, { bump: 7 }))).code, 0);
  });

  test('lista cortada pela metade é recusada, porque os bosses que faltam virariam zero', async (t) => {
    const box = await sandbox(t, WEEK);
    await box.collect('2027-01-10T09:50:03-03:00', page({ Hatebreeder: [1, 1] }, { size: 1200 }));
    const r = await box.collect('2027-01-11T09:50:03-03:00', page({}, { size: 600 }));
    assert.equal(r.code, 1, 'aceitou 600 criaturas um dia depois de ler 1.201');
  });

  test('sem rede para o GitHub: avisa, guarda, e a coleta seguinte envia as duas leituras', async (t) => {
    const box = await sandbox(t, WEEK);
    box.offline();
    const a = await box.collect(NOW, page({ Hatebreeder: [1, 1] }));
    assert.equal(a.code, 0); assert.match(notices(a.out).at(-1), /salva no Mac, mas não consegui enviar/);
    assert.equal(box.pub().readings.length, 8); assert.equal(box.commits(), 0);
    box.online();
    const b = await box.collect('2027-01-10T10:20:03-03:00', page({ Hatebreeder: [1, 1] }, { bump: 3 }), ['--force']);
    assert.equal(b.code, 0); assert.equal(notices(b.out).length, 1);
    assert.equal(box.remotePub().readings.length, 9); assert.equal(box.commits(), 2);
  });

  test('envio que falhou é refeito já na próxima execução, mesmo sem coleta pendente', async (t) => {
    const box = await sandbox(t, WEEK);
    box.offline(); await box.collect('2027-01-10T10:20:03-03:00', page());
    box.online(); await box.run([], { now: '2027-01-10T10:25:00-03:00' });
    assert.equal(box.commits(), 1, 'a leitura só sairia do Mac às 9h50 do dia seguinte');
  });

  test('commit de outro lugar na branch de dados não trava os envios seguintes', async (t) => {
    const box = await sandbox(t, WEEK);
    await box.collect(NOW, page());
    const other = path.join(box.root, 'outro');
    box.git('clone', '-q', '--branch', 'dimensian-data', box.bare, other);
    fs.writeFileSync(path.join(other, 'vercel.json'), '{}');
    const g = (...a) => box.git('-C', other, ...a);
    g('add', '-A'); g('-c', 'user.name=x', '-c', 'user.email=x@x', 'commit', '-qm', 'pelo site do GitHub'); g('push', '-q', 'origin', 'HEAD:dimensian-data');
    const r = await box.collect('2027-01-11T09:50:03-03:00', page({}, { bump: 1 }));
    assert.equal(box.pub().readings.length, 9, 'nada se perde no Mac'); assert.equal(r.code, 0);
    assert.equal(box.remotePub().readings.length, 9, 'o site não recebe mais nada');
    assert.equal(box.remoteGit('show', 'dimensian-data:vercel.json'), '{}', 'o commit do outro lugar continua lá');
  });

  test('sobra de um git interrompido (index.lock antigo) não trava os envios', async (t) => {
    const box = await sandbox(t, WEEK), f = path.join(box.data, '.git/index.lock');
    fs.writeFileSync(f, ''); const old = new Date(Date.now() - 2 * DAY); fs.utimesSync(f, old, old);
    await box.collect(NOW, page());
    assert.equal(box.commits(), 1);
  });

  test('leitura gravada com o relógio adiantado não silencia as coletas seguintes', async (t) => {
    const box = await sandbox(t, { readings: [...WEEK.readings, reading('2028-01-10T09:50:20-03:00', {}, 3)] });
    const r = await box.run([], { now: NOW, wait: 300 });
    assert.doesNotMatch(r.out, /nada pendente/);
  });

  for (const [missed, now, text] of [
    [1, '2027-01-11T09:50:03-03:00', 'Fiquei 1 dia sem rodar. Nesse tempo: Hatebreeder (10/01).'],
    [3, '2027-01-13T09:50:03-03:00', 'Fiquei 3 dias sem rodar. Nesse tempo: Oodok Witchmaster 2x (entre 09/01 e 11/01), Hatebreeder (12/01).'],
    [9, '2027-01-19T09:50:03-03:00', 'Fiquei 9 dias sem rodar. Nesse tempo: Oodok Witchmaster 2x (entre 12/01 e 17/01), Hatebreeder (18/01). Passou de 7 dias, então parte do período ficou sem dados.'],
  ]) {
    test(`Mac parado por ${missed} ${missed === 1 ? 'dia' : 'dias'}: o aviso e o que vai para o site`, async (t) => {
      const box = await sandbox(t, WEEK);
      const r = await box.collect(now, page({ Hatebreeder: [1, 1], ...(missed > 1 ? { 'Oodok Witchmaster': [0, 2] } : {}) }));
      assert.equal(r.code, 0, r.out); assert.deepEqual(notices(r.out), [text]);
      const s = site(box.remotePub(), now.replace('09:50', '09:58')), gap = s.gaps.at(-1);
      assert.equal(gap.missed, missed); assert.equal(gap.lost, missed === 9);
      const days = s.coverage.filter((c) => c.day >= '2027-01-09');
      if (missed === 1) assert.deepEqual(days.slice(0, 2).map((d) => d.status), ['recuperado', 'lido']);
      if (missed === 3) assert.deepEqual(days.slice(0, 4).map((d) => d.status), ['estimado', 'estimado', 'estimado', 'lido']);
      if (missed === 9) { assert.deepEqual(days.slice(0, 2).map((d) => d.status), ['sem-dados', 'sem-dados']); assert.ok(days.slice(3).every((d) => d.status !== 'sem-dados')); }
      if (missed > 1) assert.equal(boss(s, 'oodok-witchmaster').kills[0].lo, 2);
      assert.equal(boss(s, 'hatebreeder').kills.length, 1);
    });
  }

  test('os totais de 10 para 12 depois de 3 dias viram 2 mortes', async (t) => {
    const box = await sandbox(t, { readings: [...daily(3, 9), reading('2027-01-10T09:50:20-03:00', { 'oodok-witchmaster': [10, 10] }, 50)] });
    const r = await box.collect('2027-01-14T09:50:03-03:00', page({ 'Oodok Witchmaster': [0, 12] }));
    assert.deepEqual(notices(r.out), ['Fiquei 3 dias sem rodar. Nesse tempo: Oodok Witchmaster 2x (entre 10/01 e 12/01).']);
  });

  test('ler mais tarde no mesmo dia não é "1 dia sem rodar"', async (t) => {
    const box = await sandbox(t, WEEK), r = await box.collect('2027-01-10T14:00:00-03:00', page());
    assert.doesNotMatch(r.out, /sem rodar/); // leu em 09/01 e em 10/01: nenhum dia ficou sem leitura
  });

  test('published.json corrompido: falha com aviso e não sobrescreve nem envia', async (t) => {
    const box = await sandbox(t, WEEK);
    fs.writeFileSync(box.file, '{"birth":1798');
    for (const args of [[], ['--force'], ['--publish']]) {
      const r = await box.run(args, { now: NOW });
      assert.equal(r.code, 1); assert.equal(notices(r.out).length, 1); assert.equal(read(box), '{"birth":1798'); assert.equal(box.commits(), 0);
    }
  });

  test('published.json corrompido pode ser refeito com --rebuild', async (t) => {
    const box = await sandbox(t, WEEK);
    await box.collect(NOW, page());
    fs.writeFileSync(box.file, '');
    const r = await box.run(['--rebuild'], { now: '2027-01-10T12:00:00-03:00' });
    assert.equal(r.code, 0, notices(r.out)[0]);
    assert.ok(box.pub().readings.length >= 8);
  });

  test('arquivo bruto corrompido não atrapalha a coleta do dia nem estraga o publicado', async (t) => {
    const box = await sandbox(t, WEEK);
    fs.writeFileSync(path.join(box.raw, '2027-01-05T125020Z.json.gz'), 'cortado');
    assert.equal((await box.collect(NOW, page())).code, 0);
    const before = read(box); await box.run(['--rebuild'], { now: NOW });
    assert.equal(read(box), before);
  });

  test('um arquivo bruto corrompido não impede refazer com os outros', async (t) => {
    const box = await sandbox(t);
    await box.collect(NOW, page());
    fs.writeFileSync(path.join(box.raw, '2027-01-05T125020Z.json.gz'), 'cortado');
    const r = await box.run(['--rebuild'], { now: NOW });
    assert.equal(r.code, 0, notices(r.out)[0]);
  });

  test('desafio do Cloudflare: avisa uma vez, espera a pessoa e segue; sem resposta, desiste e libera a trava', async (t) => {
    const ok = await sandbox(t, WEEK), a = ok.start([], { now: NOW, wait: 2000, human: 15_000 });
    const { id } = await ok.job();
    for (let i = 0; i < 3; i++) await ok.report({ type: 'challenge' });
    await sleep(2500); // passa do prazo normal: agora vale o prazo da pessoa
    await ok.report({ type: 'reading', id, t: T(NOW), entries: page() });
    const ra = await a.done;
    assert.equal(ra.code, 0, ra.out); assert.equal(notices(ra.out).filter((x) => /Cloudflare/.test(x)).length, 1);

    const no = await sandbox(t, WEEK), before = read(no), b = no.start([], { now: NOW, human: 700 });
    await no.job(); await no.report({ type: 'challenge' });
    const rb = await b.done;
    assert.equal(rb.code, 1); assert.match(notices(rb.out)[1], /ficou sem resposta/); intact(no, before);
  });

  test('extensão desligada, Chrome ausente e porta ocupada terminam com aviso, sem gravar nada', async (t) => {
    const off = await sandbox(t, WEEK), before = read(off), r = await off.run([], { now: NOW, wait: 400 });
    assert.equal(r.code, 1); assert.match(notices(r.out)[0], /extensão não respondeu/); intact(off, before);
    const none = await sandbox(t, WEEK), x = await none.run([], { now: NOW, extra: { DIMENSIAN_OPEN: '/nao/existe' } });
    assert.equal(x.code, 1); assert.match(notices(x.out)[0], /Não consegui abrir o Chrome/); intact(none, before);
    const busy = await sandbox(t, WEEK), s = net.createServer().listen(busy.port, '127.0.0.1');
    t.after(() => s.close());
    const y = await busy.run([], { now: NOW }); assert.equal(y.code, 1); assert.equal(notices(y.out).length, 1); intact(busy, before);
  });
});

describe('segurança', { concurrency: 4 }, () => {
  test('o servidor local recusa outra origem, outra extensão, outro caminho, outro pedido e corpo enorme', async (t) => {
    const box = await sandbox(t, WEEK), run = box.start([], { now: NOW });
    const { id } = await box.job(), body = JSON.stringify({ type: 'reading', id, t: T(NOW), entries: page() });
    const post = (o) => request(box.port, { method: 'POST', url: '/report', body, ...o });
    for (const origin of ['https://rubinot.com.br', 'https://exemplo.com', 'null', 'chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', `${ORIGIN}.exemplo.com`, `http://127.0.0.1:${box.port}`]) {
      assert.equal((await post({ origin })).status, 403, origin);
      const g = await request(box.port, { origin }); assert.equal(g.status, 403, origin); assert.equal(g.text, '');
      const o = await request(box.port, { method: 'OPTIONS', url: '/report', origin }); assert.equal(o.status, 403); assert.equal(o.headers['access-control-allow-origin'], undefined);
    }
    assert.equal((await post({})).status, 404, 'POST sem Origin');
    for (const url of ['/', '/report', '/job/', '/job?x=1', '/../job']) assert.equal((await request(box.port, { url, origin: ORIGIN })).status, 404, url);
    assert.equal((await request(box.port, { method: 'PUT', url: '/report', origin: ORIGIN, body })).status, 404);
    assert.equal((await post({ origin: ORIGIN, body: '{quebrado' })).status, 400);
    assert.deepEqual((await post({ origin: ORIGIN, body: JSON.stringify({ type: 'reading', id: 'outro', entries: page() }) })).json, {}, 'pedido de outra execução é ignorado');
    await assert.rejects(post({ origin: ORIGIN, body: 'x'.repeat(6e6) }), 'corpo acima do limite derruba a conexão');
    assert.equal(run.p.exitCode, null, 'a rotina continua esperando a leitura certa');
    const allowed = await request(box.port, { origin: ORIGIN }); assert.equal(allowed.headers['access-control-allow-origin'], ORIGIN);
    assert.deepEqual((await post({ origin: ORIGIN })).json, { close: true });
    assert.equal((await run.done).code, 0);
    await assert.rejects(request(box.port), 'o servidor fecha depois da coleta');
  });

  test('o servidor só escuta nesta máquina', async (t) => {
    const ip = Object.values(os.networkInterfaces()).flat().find((i) => i.family === 'IPv4' && !i.internal)?.address;
    if (!ip) return t.skip('sem outra interface de rede');
    const box = await sandbox(t, WEEK), run = box.start([], { now: NOW }); await box.job();
    await assert.rejects(new Promise((ok, no) => { const s = net.connect(box.port, ip, () => { s.destroy(); ok(); }); s.on('error', no); s.setTimeout(1000, () => { s.destroy(); no(new Error('sem resposta')); }); }));
    run.p.kill(); await run.done;
  });

  test('a extensão pede o mínimo: só a página de kill statistics e o servidor local', async () => {
    const m = JSON.parse(fs.readFileSync(path.join(COLLECTOR, 'extension/manifest.json'), 'utf8'));
    assert.deepEqual(Object.keys(m).sort(), ['background', 'content_scripts', 'description', 'host_permissions', 'key', 'manifest_version', 'name', 'version']);
    assert.deepEqual(m.host_permissions, ['http://127.0.0.1/*']);
    assert.deepEqual(m.content_scripts.map((c) => [c.matches, c.js]), [[['https://rubinot.com.br/killstats*'], ['content.js']]]);
    const { createHash } = await import('node:crypto');
    const id = [...createHash('sha256').update(Buffer.from(m.key, 'base64')).digest('hex').slice(0, 32)].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
    assert.equal(id, EXT_ID, 'a chave da extensão e o ID que a rotina aceita precisam combinar');
    const run = fs.readFileSync(path.join(COLLECTOR, 'run.mjs'), 'utf8'), bg = fs.readFileSync(path.join(COLLECTOR, 'extension/background.js'), 'utf8');
    assert.ok(run.includes(EXT_ID)); assert.equal(bg.match(/127\.0\.0\.1:(\d+)/)[1], run.match(/DIMENSIAN_PORT \?\? (\d+)/)[1], 'mesma porta dos dois lados');
  });

  test('nem o publicado nem os commits levam e-mail, nome ou pastas da pessoa', async (t) => {
    const box = await sandbox(t, WEEK);
    fs.writeFileSync(path.join(box.userHome, '.gitconfig'), '[user]\n\tname = Fulana de Tal\n\temail = fulana@pessoal.com\n');
    await box.collect(NOW, page({ Hatebreeder: [1, 1], 'Criatura Nova': [0, 1] }));
    const all = box.remoteGit('log', '-p', '--format=fuller', 'dimensian-data');
    assert.match(all, /Coleta Dimensian <dono@users\.noreply\.github\.com>/);
    assert.doesNotMatch(all.replaceAll('dono@users.noreply.github.com', ''), /fulana|\w@\w|\/Users\/|\/home\/|\/tmp\//i);
    assert.ok(!all.includes(box.root));
    assert.deepEqual(Object.keys(box.remotePub()).sort(), ['birth', 'forecasts', 'mode', 'readings', 'review', 'sightings']);
  });

  test('só os arquivos do site são enviados, não o que cair por engano na pasta de dados', async (t) => {
    const box = await sandbox(t, WEEK);
    fs.writeFileSync(path.join(box.data, '.DS_Store'), 'x'); fs.writeFileSync(path.join(box.data, 'published.json.tmp'), '{"cor'); fs.writeFileSync(path.join(box.data, 'anotacoes.txt'), 'particular');
    await box.collect(NOW, page());
    assert.deepEqual(box.remoteGit('ls-tree', '-r', '--name-only', 'dimensian-data').split('\n'), ['published.json']);
  });

  test('assinatura de commits ligada no git da pessoa não trava nem identifica os commits de dados', async (t) => {
    const box = await sandbox(t, WEEK), gpg = path.join(box.bin, 'gpg-falso');
    fs.writeFileSync(gpg, `#!/bin/sh\ntouch '${box.root}/assinou'\nexit 2\n`, { mode: 0o755 }); // como o gpg sem terminal para pedir a senha
    fs.writeFileSync(path.join(box.userHome, '.gitconfig'), `[commit]\n\tgpgsign = true\n[gpg]\n\tprogram = ${gpg}\n`);
    await box.collect(NOW, page());
    assert.equal(fs.existsSync(path.join(box.root, 'assinou')), false, 'tentou assinar com a chave pessoal');
    assert.equal(box.commits(), 1);
  });
});

describe('navegador de verdade', { skip: noBrowser }, () => {
  let chrome, dir, port;
  before(async () => {
    port = await freePort(); dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coleta-chrome-'));
    chrome = await browser(dir, port);
  });
  after(async () => { await chrome?.close(); if (dir) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });

  const good = page({ Hatebreeder: [1, 1] }), OK = () => ({ body: HTML }), API = () => ({ body: api(good) });
  /** Aqui o relógio é o real, porque o Chromium usa o dele. */
  async function visit(t, { page: p = OK, api: a = API, wait = 15_000, human = 15_000, during } = {}) {
    const now = Date.now(), box = await sandbox(t, { port, readings: [reading(now - 24 * HOUR, {}, 1)], pub: { birth: now - 6 * DAY } });
    Object.assign(chrome.site, { page: p, api: a, requests: [] });
    const before = read(box), run = box.start(['--force'], { wait, human }), tab = await chrome.follow(box, run);
    await during?.(tab, box);
    const r = await run.done;
    const s = { box, before, tab, ...r, says: notices(r.out), requests: chrome.site.requests };
    t.after(() => tab.close().catch(() => {}));
    return s;
  }
  const refused = (v, why) => { assert.equal(v.code, 1, v.out); assert.match(v.says.at(-1), why); intact(v.box, v.before); assert.equal(v.box.commits(), 0); };

  test('página, extensão, rotina, commit e site, de ponta a ponta', async (t) => {
    const v = await visit(t);
    assert.equal(v.code, 0, v.out);
    assert.deepEqual(v.requests, ['GET /killstats', 'GET /api/killstats?world=48']);
    assert.deepEqual(v.box.readRaw(v.box.raws()[0]).entries, good);
    assert.equal(v.box.remotePub().readings.length, 2); assert.equal(v.box.commits(), 1);
    const s = site(v.box.remotePub(), new Date().toISOString());
    assert.equal(boss(s, 'hatebreeder').kills[0].lo, 1);
    for (let i = 0; i < 100 && !v.tab.isClosed(); i++) await sleep(20);
    assert.equal(v.tab.isClosed(), true, 'a aba da coleta fecha sozinha');
  });

  test('a mesma página aberta pela pessoa, sem coleta em andamento, não faz nada', async () => {
    Object.assign(chrome.site, { page: OK, api: API, requests: [] });
    const tab = await chrome.ctx.newPage(); await tab.goto('https://rubinot.com.br/killstats'); await sleep(500);
    assert.deepEqual(chrome.site.requests, ['GET /killstats']); assert.equal(tab.isClosed(), false); await tab.close();
  });

  test('desafio que a pessoa libera: avisa uma vez e a coleta continua', async (t) => {
    let solved = false;
    const v = await visit(t, { page: () => (solved ? OK() : { status: 403, body: CHALLENGE }), during: async () => { await sleep(1800); solved = true; } });
    assert.equal(v.code, 0, v.out); assert.equal(v.says.filter((x) => /Cloudflare/.test(x)).length, 1); assert.equal(v.box.commits(), 1);
  });

  test('desafio que ninguém libera: só espera, não tenta resolver e deixa a aba aberta', async (t) => {
    const v = await visit(t, { page: () => ({ status: 403, body: CHALLENGE }), human: 3000 });
    refused(v, /ficou sem resposta/);
    assert.ok(v.requests.length >= 2); assert.ok(v.requests.every((x) => x === 'GET /killstats'), v.requests.join());
    assert.equal(v.tab.isClosed(), false);
  });

  test('desafio só na API: recarrega uma vez e segue quando libera', async (t) => {
    let n = 0;
    const v = await visit(t, { api: () => (n++ ? API() : { status: 403, body: CHALLENGE }) });
    assert.equal(v.code, 0, v.out); assert.equal(n, 2); assert.match(v.says[0], /Cloudflare/);
  });

  test('formato novo, lista curta, HTTP 500 e mundo trocado são recusados com o motivo', async (t) => {
    refused(await visit(t, { api: () => ({ body: { data: [] } }) }), /Resposta inesperada do Rubinot \(HTTP 200\)/);
    refused(await visit(t, { api: () => ({ body: { entries: [{ nome: 'Rat' }] } }) }), /só 1 criaturas/);
    refused(await visit(t, { api: () => ({ body: { entries: good.map(([race_name, d]) => ({ race_name, kills: d })) } }) }), /mudou de formato/);
    refused(await visit(t, { api: () => ({ status: 500, body: { error: 'x' } }) }), /HTTP 500/);
    refused(await visit(t, { page: () => ({ body: HTML.replace('Dimensian', 'Outro') }) }), /agora é "Outro"/);
  });

  test('erro 500 em HTML não é confundido com verificação do Cloudflare', async (t) => {
    const v = await visit(t, { api: () => ({ status: 500, body: '<title>500 Internal Server Error</title>' }), human: 1000 });
    assert.equal(v.says.filter((x) => /Cloudflare/.test(x)).length, 0, 'pediu para a pessoa resolver uma verificação que não existe');
  });

  test('sem internet: termina no prazo, avisa e não grava nada', async (t) => {
    await chrome.ctx.setOffline(true);
    try { refused(await visit(t, { wait: 1200 }), /./); } finally { await chrome.ctx.setOffline(false); }
  });
});
