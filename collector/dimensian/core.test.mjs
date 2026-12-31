import test from 'node:test';
import assert from 'node:assert/strict';
import { ingest, isDue, lastTarget, newNames, newNamesText, summary, toReading, validate } from './core.mjs';
import { DAY } from '../../lib/dimensian/time.mjs';

const T = (s) => Date.parse(s);
const bosses = [{ name: 'Yaga the Crone', slug: 'yaga' }, { name: 'Burster', slug: 'burster' }];
const priors = { 'yaga the crone': { events: 50, E: [0, 0, 0, 0, 5, 20, 10], N: [50, 50, 50, 50, 50, 45, 25] } };
const base = { birth: T('2026-12-23T13:00:00Z'), mode: 'rolling', readings: [], forecasts: [] };
const filler = Array.from({ length: 900 }, (_, i) => [`Rat ${i}`, 5, 40]);

test('sabe quando há coleta pendente, inclusive depois de o Mac acordar tarde', () => {
  assert.equal(lastTarget(T('2027-01-10T15:00:00-03:00')), T('2027-01-10T09:50:00-03:00'));
  assert.equal(lastTarget(T('2027-01-10T09:00:00-03:00')), T('2027-01-09T09:50:00-03:00'));
  assert.equal(isDue([{ t: T('2027-01-10T09:50:20-03:00') }], T('2027-01-10T09:53:00-03:00')), false);
  assert.equal(isDue([{ t: T('2027-01-10T09:50:20-03:00') }], T('2027-01-10T10:20:00-03:00')), false);
  assert.equal(isDue([{ t: T('2027-01-07T10:20:10-03:00') }], T('2027-01-10T08:00:00-03:00')), true);
});

test('recusa leitura quebrada em vez de gravar zero', () => {
  assert.match(validate([], null, 0), /só 0/);
  assert.match(validate(filler.map(([n]) => [n, undefined, 1]), null, 0), /formato/);
  assert.match(validate(filler.map(([n]) => [n, 0, 1]), null, 0), /zerada/);
  assert.match(validate(filler, { t: 0, total: 4500 }, DAY), /congelada/);
  assert.equal(validate(filler, { t: 0, total: 4400 }, DAY), null);
});

test('o nome do boss casa mesmo com maiúsculas diferentes; desconhecido raro vai para revisão', () => {
  const { reading, review } = toReading([['Yaga The Crone', 1, 1], ['Dire Penguin', 0, 1], ['Rat', 9, 99]], bosses, 1);
  assert.deepEqual(reading.b, { yaga: [1, 1] });
  assert.deepEqual(review, [['Dire Penguin', 0, 1]]);
});

test('às 9h50 grava a previsão do dia que começa às 10h, uma vez só', () => {
  const a = ingest(base, { t: T('2027-01-02T09:50:10-03:00'), total: 1, b: {} }, { bosses, priors });
  assert.equal(a.pub.forecasts[0].day, '2027-01-02');
  assert.equal(a.pub.forecasts[0].late, undefined);
  const b = ingest(a.pub, { t: T('2027-01-02T10:20:10-03:00'), total: 2, b: {} }, { bosses, priors });
  assert.equal(b.pub.forecasts.length, 1);
  const c = ingest(base, { t: T('2027-01-02T16:00:00-03:00'), total: 1, b: {} }, { bosses, priors });
  assert.equal(c.pub.forecasts[0].late, true);
});

test('depois de dias parado, o aviso diz quantos dias e o que morreu', () => {
  const r1 = { t: T('2027-01-10T09:50:00-03:00'), total: 1, b: { burster: [10, 10] } };
  const pub = ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-09'].map((d, i) => ({ t: T(`${d}T09:50:00-03:00`), total: i, b: {} }));

  const r2 = { t: T('2027-01-14T09:50:00-03:00'), total: 9, b: { burster: [0, 12] } };
  const { state } = ingest({ ...base, readings: [...pub, r1] }, r2, { bosses, priors });
  assert.equal(summary(state, r2), 'Fiquei 3 dias sem rodar. Nesse tempo: Burster 2x (entre 10/01 e 12/01).');
});

test('o nome que o site grava também conta quando a lista usa outro (Shlorg / Weakened Shlorg)', () => {
  const list = [{ name: 'Shlorg', slug: 'shlorg', aliases: ['Weakened Shlorg'] }];
  const { reading } = toReading([['Weakened Shlorg', 1, 1], ['shlorg', 0, 1]], list, 0);
  assert.deepEqual(reading.b.shlorg, [1, 2]);
});

test('nome raro inédito avisa; conhecido, comum, de quest ou da lista não', () => {
  const entries = [['Mystic Jaguar', 1, 1], ['yaga the crone', 1, 1], ['Rat', 0, 900], ['The Time Guardian', 1, 1], ['Wild Horse', 0, 3], ['Sumiu', 0, 0]];
  assert.deepEqual(newNames(entries, bosses, ['Wild Horse'], ['The Time Guardian']), ['Mystic Jaguar']);
  assert.equal(newNamesText(['Mystic Jaguar']), 'Nome raro novo no Dimensian: Mystic Jaguar. Se quiser acompanhar, peça para entrar na lista.');
  assert.equal(newNamesText([]), null);
});
