import { Link } from 'react-router-dom';
import { ArrowLeft, Compass } from 'lucide-react';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';

export function NotFoundPage() {
  return (
    <div className="mx-auto max-w-lg px-4 py-20">
      <Card className="p-10 text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-soft text-brand">
          <Compass className="h-7 w-7" aria-hidden="true" />
        </span>
        <h1 className="mt-5 text-2xl font-extrabold text-ink">Page not found</h1>
        <p className="mt-2 text-sm text-ink-muted">
          That storefront page does not exist. Head back to the FASTY homepage or browse the sample
          catalogue.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link to="/">
            <Button>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to home
            </Button>
          </Link>
          <Link to="/shop">
            <Button variant="outline">Shop groceries</Button>
          </Link>
        </div>
      </Card>
    </div>
  );
}
