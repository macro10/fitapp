/** A row of numbers to pick one from. `optionLabel(n)` is what a screen reader says; `className` sets the columns. */
export default function NumberChoice({ label, options, value, onChange, optionLabel, disabled, className }) {
  return (
    // The gaps are inside the buttons, to keep the targets wide
    <div role="group" aria-label={label} className={`-mx-[3px] grid gap-y-1.5 ${className}`}>
      {options.map((n) => (
        <button
          key={n}
          type="button"
          aria-label={optionLabel(n)}
          aria-pressed={n === value}
          disabled={disabled}
          onClick={() => onChange(n)}
          className="group min-h-[52px] px-[3px] focus-visible:outline-none"
        >
          <span
            className={`flex h-[52px] items-center justify-center rounded-xl text-lg font-semibold tabular-nums transition-colors group-focus-visible:ring-2 group-focus-visible:ring-ring group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-background ${
              n === value ? "bg-primary text-primary-foreground" : "bg-muted text-foreground hover:bg-muted/70"
            }`}
          >
            {n}
          </span>
        </button>
      ))}
    </div>
  );
}
