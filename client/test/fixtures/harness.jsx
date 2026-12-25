import { MemoryRouter } from 'react-router-dom';
import { renderToStaticMarkup } from 'react-dom/server';
import App from '../../src/App.jsx';
import { CartPage } from '../../src/pages/CartPage.jsx';
import { CheckoutPage } from '../../src/pages/CheckoutPage.jsx';
import { CartProvider } from '../../src/context/CartContext.jsx';
import { ToastProvider } from '../../src/context/ToastContext.jsx';
import { ThemeProvider } from '../../src/theme/ThemeProvider.jsx';

export function renderFixture(mode) {
  if (mode === 'cart') {
    return renderToStaticMarkup(
      <ThemeProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={['/cart']}>
            <CartPage />
          </MemoryRouter>
        </ToastProvider>
      </ThemeProvider>
    );
  }
  if (mode === 'checkout') {
    return renderToStaticMarkup(
      <ThemeProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={['/checkout']}>
            <CheckoutPage />
          </MemoryRouter>
        </ToastProvider>
      </ThemeProvider>
    );
  }
  return renderToStaticMarkup(
    <ThemeProvider>
      <CartProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={['/demo']}>
            <App />
          </MemoryRouter>
        </ToastProvider>
      </CartProvider>
    </ThemeProvider>
  );
}
