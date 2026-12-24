import { Link } from 'react-router-dom';
import { ArrowLeft, ShieldAlert } from 'lucide-react';
import { Button } from '../components/ui/Button.jsx';

export function AccessDenied() {
  return (
    <div className="mx-auto max-w-xl px-4 py-16">
      <p className="mb-6 text-xl font-extrabold tracking-tight text-brand">FASTY</p>
      <div
        role="alert"
        className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
      >
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <div>
          <p className="font-semibold">Access denied — this demo profile cannot open this workspace</p>
          <p className="mt-1 opacity-85">
            Sign in with an administrator demo profile, or return to the storefront.
          </p>
        </div>
      </div>
      <div className="mt-5 flex flex-wrap gap-3">
        <Link to="/">
          <Button variant="outline">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to storefront
          </Button>
        </Link>
      </div>
    </div>
  );
}
