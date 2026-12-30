export default function Tabs<T extends string>({ label, options, value, onChange }: { label: string; options: readonly (readonly [T, string])[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-lg border border-border bg-surface p-1" role="group" aria-label={label}>
      {options.map(([id, text]) => (
        <button key={id} type="button" onClick={() => onChange(id)} aria-pressed={value === id}
          className={`rounded-md px-3 py-1.5 text-[13px] font-medium ${value === id ? 'bg-purple-500/20 text-white' : 'text-secondary hover:text-white'}`}>
          {text}
        </button>
      ))}
    </div>
  );
}
