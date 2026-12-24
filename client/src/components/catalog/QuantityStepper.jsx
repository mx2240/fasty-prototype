import { Minus, Plus } from 'lucide-react';

export function QuantityStepper({
  value,
  min = 1,
  max = 20,
  onChange,
  label = 'Quantity',
  size = 'sm'
}) {
  const buttonSize = size === 'md' ? 'h-10 w-10' : 'h-8 w-8';
  const textSize = size === 'md' ? 'min-w-[2.5rem] text-sm' : 'min-w-[2rem] text-xs';

  return (
    <div
      className="inline-flex items-center rounded-xl border border-surface-border bg-surface-card p-0.5"
      role="group"
      aria-label={label}
    >
      <button
        type="button"
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={value <= min}
        aria-label={`Decrease ${label.toLowerCase()}`}
        className={`${buttonSize} inline-flex items-center justify-center rounded-lg text-ink transition-colors hover:bg-brand-soft hover:text-brand-dark disabled:cursor-not-allowed disabled:opacity-35`}
      >
        <Minus className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      <span
        aria-live="polite"
        className={`${textSize} text-center font-bold tabular-nums text-ink`}
      >
        {value}
      </span>
      <button
        type="button"
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={value >= max}
        aria-label={`Increase ${label.toLowerCase()}`}
        className={`${buttonSize} inline-flex items-center justify-center rounded-lg text-ink transition-colors hover:bg-brand-soft hover:text-brand-dark disabled:cursor-not-allowed disabled:opacity-35`}
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
