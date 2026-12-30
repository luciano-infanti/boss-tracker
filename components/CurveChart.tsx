'use client';

import { useState } from 'react';
import { br, pct } from '@/lib/dimensian/format';

/** Corta a cauda quase vazia, mantendo pelo menos duas semanas. */
function trim(all: number[]) {
  let end = all.length;
  while (end > 15 && all[end - 1] < 0.003) end--;
  return all.slice(0, end);
}

/** Chance de a próxima morte cair em cada dia. Uma série só, então sem legenda. */
export default function CurveChart({ start, curve: all }: { start: string; curve: number[] }) {
  const curve = trim(all);
  const [hover, setHover] = useState<number | null>(null);
  const t0 = Date.parse(`${start}T00:00:00Z`);
  const day = (i: number) => new Date(t0 + i * 86400_000).toISOString().slice(0, 10);
  const max = Math.max(...curve, 0.01), peak = curve.indexOf(max), i = hover ?? peak;
  const W = 640, H = 150, bw = W / curve.length;
  return (
    <figure>
      <figcaption className="mb-2 text-sm text-secondary">
        <span className="font-semibold text-white tabular-nums">{pct(curve[i])}</span> de chance de a próxima morte ser em {br(day(i))}{hover === null ? ', o dia mais provável' : ''}
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H + 1}`} className="w-full" role="img" aria-label={`Chance por dia. Mais provável: ${br(day(peak))}, ${pct(max)}`} onMouseLeave={() => setHover(null)}>
        <line x1="0" x2={W} y1={H} y2={H} stroke="#3a3d4a" />
        {curve.map((p, k) => {
          const h = Math.max(p > 0.0005 ? 1.5 : 0, (p / max) * (H - 8)), r = Math.min(4, h);
          return (
            <g key={k} onMouseEnter={() => setHover(k)}>
              <rect x={k * bw} y="0" width={bw} height={H} fill="transparent" />
              <path d={`M${k * bw + 1} ${H}v${-(h - r)}q0 ${-r} ${r} ${-r}h${bw - 2 - 2 * r}q${r} 0 ${r} ${r}v${h - r}z`} fill="#9333ea" fillOpacity={k === i ? 1 : 0.6} />
            </g>
          );
        })}
      </svg>
      <div className="relative mt-1 h-4 text-[11px] text-secondary tabular-nums" aria-hidden>
        {[0, 7, 14, 21, 28, 35, 42].filter((k) => k < curve.length - 1).map((k) => (
          <span key={k} className={`absolute ${k ? '-translate-x-1/2' : ''}`} style={{ left: `${k ? ((k + 0.5) / curve.length) * 100 : 0}%` }}>{br(day(k))}</span>
        ))}
      </div>
    </figure>
  );
}
