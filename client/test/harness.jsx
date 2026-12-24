import { MemoryRouter } from 'react-router-dom';
import { renderToStaticMarkup } from 'react-dom/server';
import App from '../src/App.jsx';
import { CartProvider } from '../src/context/CartContext.jsx';
import { ToastProvider } from '../src/context/ToastContext.jsx';
import { ThemeProvider } from '../src/theme/ThemeProvider.jsx';

/** Mirrors main.jsx provider composition for server-side render smoke tests. */
export function renderApp(route) {
  return renderToStaticMarkup(
    <ThemeProvider>
      <CartProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={[route]}>
            <App />
          </MemoryRouter>
        </ToastProvider>
      </CartProvider>
    </ThemeProvider>
  );
}
