// Tempo do jogo. O server save do RubinOT é às 10h de Brasília (13h UTC; o Brasil não tem horário de verão).
export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;
export const SERVER_SAVE_UTC_HOUR = 13;
export const BRT = -3 * HOUR;
const SS = SERVER_SAVE_UTC_HOUR * HOUR;

/** Índice do dia de jogo (10h às 10h) que contém o instante `t` (ms). */
export const gameDay = (t) => Math.floor((t - SS) / DAY);
/** Instante (ms) em que o dia de jogo começa. */
export const dayStart = (d) => d * DAY + SS;
/** '2026-12-30' para o dia de jogo que começou às 10h de 30/12. */
export const dayKey = (d) => new Date(d * DAY).toISOString().slice(0, 10);
export const keyToDay = (k) => Math.round(Date.parse(`${k}T00:00:00Z`) / DAY);

/** Quando a página fica velha: 15 min depois, no server save, ou logo depois da coleta das 9h50 e da última nova tentativa, às 10h20. */
export function staleAt(now) {
  const save = dayStart(gameDay(now));
  const marks = [DAY - 4 * MIN, DAY, 26 * MIN].map((x) => save + x).filter((t) => t > now);
  return Math.min(now + 15 * MIN, ...marks);
}

/**
 * A página atualiza em blocos de 30 min (perto dos minutos 15 e 45). Uma leitura às 9h50 mostra
 * a situação das 9h45. Alinhar aqui também tira o ruído de rodar às 9h50m03s ou 9h50m41s.
 */
export const snap = (t) => Math.floor((t - 15 * MIN) / (30 * MIN)) * 30 * MIN + 15 * MIN;
