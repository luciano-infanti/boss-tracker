import { Search as Icon } from 'lucide-react';

export default function Search({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className="relative min-w-[180px] flex-1 sm:max-w-xs">
      <Icon size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-secondary" aria-hidden />
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder="Buscar boss" aria-label="Buscar boss"
        className="w-full rounded-lg border border-border bg-surface py-2 pl-9 pr-3 text-sm text-white placeholder:text-secondary" />
    </label>
  );
}
