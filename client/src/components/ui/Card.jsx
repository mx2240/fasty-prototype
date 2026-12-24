export function Card({ className = '', as: Component = 'div', children, ...props }) {
  return (
    <Component
      className={`rounded-2xl border border-surface-border bg-surface-card shadow-soft ${className}`}
      {...props}
    >
      {children}
    </Component>
  );
}
