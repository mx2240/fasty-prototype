import { Header } from './Header.jsx';
import { Footer } from './Footer.jsx';

export function AppShell({ children }) {
  return (
    <div className="flex min-h-screen flex-col bg-surface">
      <Header />
      <main className="flex-1">{children}</main>
      <Footer />
    </div>
  );
}
