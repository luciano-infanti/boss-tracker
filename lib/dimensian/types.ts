export type Level = 'baixa' | 'media' | 'alta';
export type DayStatus = 'lido' | 'recuperado' | 'estimado' | 'sem-dados' | 'sem-leitura' | 'aberto';
export interface Kill { days: [string, string]; lo: number; hi: number | null }
export interface Forecast {
  today: number; next3: number;
  p50: [string | null, string | null]; p80: [string | null, string | null];
  start: string; curve: number[];
  level: Level; skill: number | null; ownKills: number; priorEvents: number;
}
export interface BossView {
  name: string; slug: string; image: string; raid?: string; note?: string; wiki: string; loot?: string[];
  kills: Kill[]; last: Kill | null; since: number | null;
  forecast: Forecast | null; why?: 'sem-historico' | 'nunca-visto';
}
export interface Gap { from: number; to: number; missed: number; lost: boolean; found: { slug: string; name: string; lo: number; hi: number | null; days: [string, string] }[]; maybe: { slug: string; name: string }[] }
export interface DimensianView {
  now: number; staleAt: number; today: string; lastReading: number | null; readings: number;
  bosses: BossView[]; coverage: { day: string; status: DayStatus }[]; gaps: Gap[];
  divergences: { slug: string; name: string; t: number; by: number }[];
  score: { days: number; kills: number; top10: number; top10Rate: number | null; brier: number | null };
  review: [string, number, number][];
}
