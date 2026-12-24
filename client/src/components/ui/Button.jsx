const VARIANTS = {
  primary: 'bg-brand text-brand-on hover:bg-brand-dark shadow-card',
  secondary: 'bg-brand-soft text-brand-dark hover:bg-brand/15',
  outline: 'border border-surface-border bg-surface-card text-ink hover:border-brand hover:text-brand',
  ghost: 'text-ink-muted hover:bg-brand-soft hover:text-brand-dark'
};

const SIZES = {
  sm: 'h-9 px-3.5 text-xs',
  md: 'h-11 px-5 text-sm',
  lg: 'h-12 px-6 text-sm'
};

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  type = 'button',
  children,
  ...props
}) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-all duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
