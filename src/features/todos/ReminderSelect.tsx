// Local native selector: avoid animated portal paint issues in the reminder panel.
// The opaque themed option surface makes the labels readable before hover.
export function ReminderSelect<T extends string>({value, options, onChange, width = "w-28"}: {
  value: T;
  options: readonly {value: T; label: string}[];
  onChange: (value: T) => void;
  width?: string;
}) {
  return <select
    className={`min-w-0 max-w-full h-7 rounded-[8px] bg-elevated px-2 text-footnote text-label ${width}`}
    style={{ color: "var(--color-label)", backgroundColor: "var(--color-elevated)", opacity: 1 }}
    value={value}
    onChange={e => { const option = options.find(o => o.value === e.target.value); if (option) onChange(option.value); }}
  >{options.map(o => <option key={o.value} value={o.value} style={{ color: "var(--color-label)", backgroundColor: "var(--color-elevated)" }}>{o.label}</option>)}</select>;
}
