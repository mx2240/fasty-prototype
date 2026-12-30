// import { AlertCircle, CheckCircle2, Info } from 'lucide-react';

// const TONES = {
//   info: { style: 'border-brand/25 bg-brand-soft text-brand-dark', Icon: Info },
//   success: { style: 'border-emerald-200 bg-emerald-50 text-emerald-800', Icon: CheckCircle2 },
//   error: { style: 'border-rose-200 bg-rose-50 text-rose-800', Icon: AlertCircle }
// };

// export function Alert({ tone = 'info', title, children, className = '' }) {
//   const { style, Icon } = TONES[tone];
//   return (
//     <div
//       role={tone === 'error' ? 'alert' : 'status'}
//       className={`flex items-start gap-3 rounded-xl border p-3.5 text-sm ${style} ${className}`}
//     >
//       <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
//       <div className="space-y-0.5">
//         {title && <p className="font-semibold">{title}</p>}
//         {children && <div className="opacity-90">{children}</div>}
//       </div>
//     </div>
//   );
// }





import { AlertCircle, CheckCircle2, Info } from 'lucide-react';

const TONES = {
  info: { style: 'border-brand/25 bg-brand-soft text-brand-dark', Icon: Info },
  success: { style: 'border-emerald-200 bg-emerald-50 text-emerald-800', Icon: CheckCircle2 },
  error: { style: 'border-rose-200 bg-rose-50 text-rose-800', Icon: AlertCircle }
};

export function Alert({ tone = 'info', title, children, className = '', ...rest }) {
  const { style, Icon } = TONES[tone];
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex items-start gap-3 rounded-xl border p-3.5 text-sm ${style} ${className}`}
      {...rest}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="space-y-0.5">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className="opacity-90">{children}</div>}
      </div>
    </div>
  );
}
