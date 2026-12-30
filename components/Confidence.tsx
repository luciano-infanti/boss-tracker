import { LEVEL } from '@/lib/dimensian/format';
import type { Level } from '@/lib/dimensian/types';

export default function Confidence({ level }: { level: Level }) {
  const { label, hint, dots } = LEVEL[level];
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-secondary" title={hint}>
      <span className="flex gap-0.5" aria-hidden>
        {[1, 2, 3].map((i) => <span key={i} className={`h-1.5 w-1.5 rounded-full ${i <= dots ? 'bg-purple-400' : 'bg-white/15'}`} />)}
      </span>
      Confiança {label.toLowerCase()}
    </span>
  );
}
