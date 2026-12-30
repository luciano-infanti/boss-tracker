import type { Forecast, Kill, Level } from './types';

export const br = (day: string) => `${day.slice(8)}/${day.slice(5, 7)}`;
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
/** O dia de jogo por extenso: vai de um server save ao outro, então pega dois dias do calendário. */
export const dayRange = (day: string) => `${br(day)} às 10h a ${br(addDays(day, 1))} às 10h`;
export const never = (b: { last: Kill | null; why?: string }) => (b.last ? null : b.why === 'nunca-visto' ? 'Nunca visto no RubinOT' : 'Ainda não morreu');
export const pct = (x: number) => (x > 0 && x < 0.01 ? '<1%' : `${Math.round(x * 100)}%`);
export const when = (t: number) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(t).replace(',', ' às');
export const killText = (k: Kill) => {
  const date = k.days[0] === k.days[1] ? br(k.days[0]) : `entre ${br(k.days[0])} e ${br(k.days[1])}`;
  const n = k.hi === k.lo ? (k.lo > 1 ? ` (${k.lo}x)` : '') : k.hi === null ? ` (${k.lo}x ou mais)` : ` (${k.lo} a ${k.hi}x)`;
  return date + n;
};
export const windowText = (w: Forecast['p50']) => {
  if (!w[0]) return 'depois de 90 dias';
  if (!w[1]) return `a partir de ${br(w[0])}`;
  return w[0] === w[1] ? br(w[0]) : `${br(w[0])} a ${br(w[1])}`;
};
export const LEVEL: Record<Level, { label: string; hint: string; dots: number }> = {
  baixa: { label: 'Baixa', hint: 'Nasce quase ao acaso, ou ainda há poucas mortes', dots: 1 },
  media: { label: 'Média', hint: 'O intervalo entre mortes varia bastante', dots: 2 },
  alta: { label: 'Alta', hint: 'O intervalo entre mortes é regular', dots: 3 },
};
const deaths = (n: number) => `${n} ${n === 1 ? 'morte' : 'mortes'}`;
/** De onde vem a previsão, com os outros mundos e o Dimensian separados. */
export const dataText = (f: Forecast) => [f.priorEvents && `${deaths(f.priorEvents)} em outros mundos`, `${f.priorEvents ? f.ownKills : deaths(f.ownKills)} no Dimensian`].filter(Boolean).join(' e ');
/** Para busca: sem acento, sem maiúscula, sem apóstrofo. */
export const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f'’`]/g, '').toLowerCase().trim();
export const killCount = (kills: Kill[]) => {
  const lo = kills.reduce((s, k) => s + k.lo, 0), open = kills.some((k) => k.hi !== k.lo);
  return `${lo}${open ? ' ou mais' : ''} ${lo === 1 && !open ? 'morte' : 'mortes'}`;
};
export const diedOn = (b: { kills: Kill[] }, day: string) => b.kills.some((k) => k.days[0] === day && k.days[1] === day);
