import type { Forecast, Kill, Level } from './types';

export const br = (day: string) => `${day.slice(8)}/${day.slice(5, 7)}`;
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
  inicial: { label: 'Inicial', hint: 'Baseado só em outros mundos', dots: 1 },
  formacao: { label: 'Em formação', hint: 'Ainda há poucos intervalos no Dimensian', dots: 2 },
  boa: { label: 'Boa', hint: '4 intervalos ou mais no Dimensian', dots: 3 },
  alta: { label: 'Alta', hint: '10 intervalos ou mais no Dimensian', dots: 4 },
};
/** Para busca: sem acento, sem maiúscula, sem apóstrofo. */
export const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f'’`]/g, '').toLowerCase().trim();
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
export const killCount = (kills: Kill[]) => {
  const lo = kills.reduce((s, k) => s + k.lo, 0), open = kills.some((k) => k.hi !== k.lo);
  return `${lo}${open ? ' ou mais' : ''} ${lo === 1 && !open ? 'morte' : 'mortes'}`;
};
export const diedOn = (b: { kills: Kill[] }, day: string) => b.kills.some((k) => k.days[0] === day && k.days[1] === day);
