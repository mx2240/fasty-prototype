import { useEffect } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell.jsx';
import { HomePage } from './pages/HomePage.jsx';
import { LandingPage } from './pages/LandingPage.jsx';
import { ShopPage } from './pages/ShopPage.jsx';
import { ProductDetailPage } from './pages/ProductDetailPage.jsx';
import { CartPage } from './pages/CartPage.jsx';
import { CheckoutPage } from './pages/CheckoutPage.jsx';
import { OrderConfirmationPage } from './pages/OrderConfirmationPage.jsx';
import { OrderTrackingPage } from './pages/OrderTrackingPage.jsx';
import { TrackOrderPage } from './pages/TrackOrderPage.jsx';
import { AccountPage } from './pages/AccountPage.jsx';
import { NotFoundPage } from './pages/NotFoundPage.jsx';
import { AdminShell } from './admin/AdminShell.jsx';
import { RequireAdmin } from './admin/RequireAdmin.jsx';
import { AdminDashboardPage } from './admin/pages/AdminDashboardPage.jsx';
import { AdminProductsPage } from './admin/pages/AdminProductsPage.jsx';
import { AdminProductFormPage } from './admin/pages/AdminProductFormPage.jsx';
import { AdminProductDetailPage } from './admin/pages/AdminProductDetailPage.jsx';
import { AdminInventoryPage } from './admin/pages/AdminInventoryPage.jsx';
import { AdminOrdersPage } from './admin/pages/AdminOrdersPage.jsx';
import { AdminOrderDetailPage } from './admin/pages/AdminOrderDetailPage.jsx';
import { AdminPromotionsPage } from './admin/pages/AdminPromotionsPage.jsx';
import { AdminPromotionFormPage } from './admin/pages/AdminPromotionFormPage.jsx';
import { AdminBannersPage } from './admin/pages/AdminBannersPage.jsx';
import { AdminBannerFormPage } from './admin/pages/AdminBannerFormPage.jsx';
import { AdminUsersPage } from './admin/pages/AdminUsersPage.jsx';
import { AdminUserDetailPage } from './admin/pages/AdminUserDetailPage.jsx';
import { AdminSettingsPage } from './admin/pages/AdminSettingsPage.jsx';
import { AdminHeroPage } from './admin/pages/AdminHeroPage.jsx';
import { AdminDeliveryPage } from './admin/pages/AdminDeliveryPage.jsx';
import { WarehouseShell } from './warehouse/WarehouseShell.jsx';
import { RequireWarehouse } from './warehouse/RequireWarehouse.jsx';
import { WarehouseOverviewPage, WarehouseOrdersPage, WarehouseOrderDetailPage, WarehouseInventoryPage, WarehouseActivityPage } from './warehouse/WarehousePages.jsx';
import { RiderShell } from './rider/RiderShell.jsx';
import { RequireRider } from './rider/RequireRider.jsx';
import { RiderOverviewPage, RiderDeliveriesPage, RiderDeliveryDetailPage, RiderActivityPage } from './rider/RiderPages.jsx';

function ScrollManager() {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    if (hash) {
      const element = document.getElementById(hash.slice(1));
      if (element) {
        element.scrollIntoView({ behavior: 'smooth' });
        return;
      }
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname, hash]);

  return null;
}

function AdminRoutes() {
  return (
    <Routes>
      <Route path="/admin" element={<RequireAdmin><AdminDashboardPage /></RequireAdmin>} />
      <Route path="/admin/products" element={<RequireAdmin><AdminProductsPage /></RequireAdmin>} />
      <Route path="/admin/products/new" element={<RequireAdmin><AdminProductFormPage /></RequireAdmin>} />
      <Route path="/admin/products/:id" element={<RequireAdmin><AdminProductDetailPage /></RequireAdmin>} />
      <Route path="/admin/products/:id/edit" element={<RequireAdmin><AdminProductFormPage /></RequireAdmin>} />
      <Route path="/admin/inventory" element={<RequireAdmin><AdminInventoryPage /></RequireAdmin>} />
      <Route path="/admin/orders" element={<RequireAdmin><AdminOrdersPage /></RequireAdmin>} />
      <Route path="/admin/orders/:orderNumber" element={<RequireAdmin><AdminOrderDetailPage /></RequireAdmin>} />
      <Route path="/admin/promotions" element={<RequireAdmin><AdminPromotionsPage /></RequireAdmin>} />
      <Route path="/admin/promotions/new" element={<RequireAdmin><AdminPromotionFormPage /></RequireAdmin>} />
      <Route path="/admin/promotions/:id/edit" element={<RequireAdmin><AdminPromotionFormPage /></RequireAdmin>} />
      <Route path="/admin/banners" element={<RequireAdmin><AdminBannersPage /></RequireAdmin>} />
      <Route path="/admin/banners/new" element={<RequireAdmin><AdminBannerFormPage /></RequireAdmin>} />
      <Route path="/admin/banners/:id/edit" element={<RequireAdmin><AdminBannerFormPage /></RequireAdmin>} />
      <Route path="/admin/users" element={<RequireAdmin><AdminUsersPage /></RequireAdmin>} />
      <Route path="/admin/users/:id" element={<RequireAdmin><AdminUserDetailPage /></RequireAdmin>} />
      <Route path="/admin/settings" element={<RequireAdmin><AdminSettingsPage /></RequireAdmin>} />
      <Route path="/admin/hero" element={<RequireAdmin><AdminHeroPage /></RequireAdmin>} />
      <Route path="/admin/deliveries" element={<RequireAdmin><AdminDeliveryPage /></RequireAdmin>} />
    </Routes>
  );
}

export default function App() {
  const { pathname } = useLocation();
  const isWarehouseArea = pathname.startsWith('/warehouse');
  const isRiderArea = pathname.startsWith('/rider');
  const isAdminArea = pathname.startsWith('/admin');

  if (isWarehouseArea) {
    return (
      <RequireWarehouse>
        <WarehouseShell>
          <ScrollManager />
          <Routes>
            <Route path="/warehouse" element={<WarehouseOverviewPage />} />
            <Route path="/warehouse/incoming" element={<WarehouseOrdersPage queue="incoming" title="Incoming orders" />} />
            <Route path="/warehouse/picking" element={<WarehouseOrdersPage queue="picking" title="Picking queue" />} />
            <Route path="/warehouse/packing" element={<WarehouseOrdersPage queue="packing" title="Packing queue" />} />
            <Route path="/warehouse/dispatch" element={<WarehouseOrdersPage queue="dispatch" title="Ready for dispatch" />} />
            <Route path="/warehouse/pickup" element={<WarehouseOrdersPage queue="pickup" title="Customer pickup" />} />
            <Route path="/warehouse/orders/:orderNumber" element={<WarehouseOrderDetailPage />} />
            <Route path="/warehouse/inventory" element={<WarehouseInventoryPage />} />
            <Route path="/warehouse/activity" element={<WarehouseActivityPage />} />
          </Routes>
        </WarehouseShell>
      </RequireWarehouse>
    );
  }

  if (isRiderArea) {
    return (
      <RequireRider>
        <RiderShell>
          <ScrollManager />
          <Routes>
            <Route path="/rider" element={<RiderOverviewPage />} />
            <Route path="/rider/deliveries" element={<RiderDeliveriesPage />} />
            <Route path="/rider/deliveries/:orderNumber" element={<RiderDeliveryDetailPage />} />
            <Route path="/rider/history" element={<RiderDeliveriesPage history />} />
            <Route path="/rider/activity" element={<RiderActivityPage />} />
          </Routes>
        </RiderShell>
      </RequireRider>
    );
  }

  if (isAdminArea) {
    return (
      <AdminShell>
        <ScrollManager />
        <AdminRoutes />
      </AdminShell>
    );
  }

  if (pathname === '/') {
    return <LandingPage />;
  }

  return (
    <AppShell>
      <ScrollManager />
      <Routes>
        <Route path="/demo" element={<HomePage />} />
        <Route path="/shop" element={<ShopPage />} />
        <Route path="/products/:id" element={<ProductDetailPage />} />
        <Route path="/cart" element={<CartPage />} />
        <Route path="/checkout" element={<CheckoutPage />} />
        <Route path="/orders/:orderNumber/confirmation" element={<OrderConfirmationPage />} />
        <Route path="/orders/:orderNumber" element={<OrderTrackingPage />} />
        <Route path="/track" element={<TrackOrderPage />} />
        <Route path="/account" element={<AccountPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </AppShell>
  );
}
