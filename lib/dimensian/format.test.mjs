// Textos do site. format.ts é TypeScript: em Node sem suporte a tipos os testes são pulados.
import test from 'node:test';
import assert from 'node:assert/strict';

let f = null, skip = false;
try { f = await import('./format.ts'); } catch (e) {
  if (e.code !== 'ERR_UNKNOWN_FILE_EXTENSION') throw e;
  skip = `Node ${process.version} não lê TypeScript`;
}
const kill = (a, b, lo, hi) => ({ days: [a, b], lo, hi });

test('killText: data exata, faixa e quantidade', { skip }, () => {
  const d = '2026-12-31', e = '2027-01-02';
  assert.equal(f.killText(kill(d, d, 1, 1)), '31/12');
  assert.equal(f.killText(kill(d, d, 3, 3)), '31/12 (3x)');
  assert.equal(f.killText(kill(d, e, 1, 1)), 'entre 31/12 e 02/01');
  assert.equal(f.killText(kill(d, e, 2, 2)), 'entre 31/12 e 02/01 (2x)');
  assert.equal(f.killText(kill(d, e, 1, 3)), 'entre 31/12 e 02/01 (1 a 3x)');
  assert.equal(f.killText(kill(d, e, 2, null)), 'entre 31/12 e 02/01 (2x ou mais)');
});

test('killCount: singular, plural e "ou mais"', { skip }, () => {
  const d = '2026-12-31';
  assert.equal(f.killCount([]), '0 mortes');
  assert.equal(f.killCount([kill(d, d, 1, 1)]), '1 morte');
  assert.equal(f.killCount([kill(d, d, 1, 1), kill(d, d, 2, 2)]), '3 mortes');
  assert.equal(f.killCount([kill(d, d, 1, 2)]), '1 ou mais mortes');
  assert.equal(f.killCount([kill(d, d, 1, 1), kill(d, d, 1, null)]), '2 ou mais mortes');
});

test('windowText: um dia, faixa e além do horizonte', { skip }, () => {
  assert.equal(f.windowText(['2027-01-05', '2027-01-05']), '05/01');
  assert.equal(f.windowText(['2026-12-30', '2027-01-05']), '30/12 a 05/01');
  assert.equal(f.windowText(['2027-01-05', null]), 'a partir de 05/01');
  assert.equal(f.windowText([null, null]), 'depois de 90 dias');
});

test('pct: zero é zero, chance pequena é "<1%"', { skip }, () => {
  assert.deepEqual([0, 0.0001, 0.0099, 0.01, 0.054, 0.5, 1].map(f.pct), ['0%', '<1%', '<1%', '1%', '5%', '50%', '100%']);
});

test('fold: busca ignora acento, maiúscula, apóstrofo e espaço nas pontas', { skip }, () => {
  assert.equal(f.fold('  Yaga’s Crônica '), 'yagas cronica');
  for (const s of ["Mornenion's", 'Mornenion’s', 'MORNENION`S']) assert.equal(f.fold(s), 'mornenions');
  assert.equal(f.fold(''), '');
});

test('addDays: vira mês, ano e 29 de fevereiro', { skip }, () => {
  assert.equal(f.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(f.addDays('2027-01-01', -1), '2026-12-31');
  assert.equal(f.addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(f.addDays('2027-02-28', 1), '2027-03-01');
  assert.equal(f.addDays('2027-01-05', 0), '2027-01-05');
});

test('when: sempre no horário de Brasília', { skip }, () => {
  assert.equal(f.when(Date.parse('2026-12-30T12:50:00Z')), '30/12 às 09:50');
  assert.equal(f.when(Date.parse('2027-01-01T02:59:00Z')), '31/12 às 23:59');
  assert.equal(f.when(Date.parse('2027-01-01T03:00:00Z')), '01/01 às 00:00');
});

test('diedOn: só vale com data exata', { skip }, () => {
  const b = { kills: [kill('2027-01-01', '2027-01-03', 1, 1), kill('2027-01-05', '2027-01-05', 1, 1)] };
  assert.deepEqual(['2027-01-01', '2027-01-02', '2027-01-05'].map((d) => f.diedOn(b, d)), [false, false, true]);
});
