export default function Search({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder="Buscar" aria-label="Buscar boss"
      className="h-9 w-full rounded-lg bg-raised px-3 text-sm placeholder:text-secondary sm:w-48" />
  );
}
