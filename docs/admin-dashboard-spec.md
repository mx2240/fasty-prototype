# FASTY Admin Dashboard — Shared Implementation Spec

Common conventions (all existing code patterns must be followed):

- Node ESM (`"type": "module"` in server/package.json).
- Backend response envelope via `sendSuccess` in `server/src/utils/ApiResponse.js`:
  success: `{ success: true, message?, data?, meta? }`
  error: handled by `server/src/errors/errorHandler.js` → `{ success: false, error: { message, details? } }`.
- Controllers use `asyncHandler`; request validation uses `validate(schema)` middleware with Zod; schemas parse `{ body, query, params }`.
- Auth: demo session token via `x-demo-token` header; `requireAuth` / `requireRole(...roles)` in `server/src/middleware/auth.js`.
- Routes are registered under `/api/v1` (see `server/src/routes/index.js`).
- Repositories branch on `env.dbMode === 'mongodb'` vs in-memory `memoryStore`; keep both paths.
- Frontend: `client/src/api/endpoints.js` wraps `apiRequest`; the demo token is passed as `demoToken`; responses unwrap to `payload.data`.

## Shared data model changes

### Product (modify `server/src/models/Product.js`)
Keep existing fields (name, slug, category, unit, priceGhs, stock, emoji, accent, origin, description, isActive). Add:
- `sku: { type: String, default: '' }`
- `barcode: { type: String, default: '' }`
- `reserved: { type: Number, default: 0, min: 0 }`
- `lowStockThreshold: { type: Number, default: 5, min: 0 }`
- `image: { type: String, default: '' }` (image reference/URL)
Existing sample products must keep working unchanged.

Derived availability (server-computed, never trusted from client):
- `available = max(stock - reserved, 0)`
- `status`: 'out_of_stock' if stock <= 0; 'low_stock' if available > 0 && available <= lowStockThreshold; else 'in_stock'.

### New models
- `server/src/models/InventoryMovement.js`:
  `{ productId: String, productName: String, type: 'adjustment'|'restock', delta: Number(int), reason: String, note: String, createdAt }` (timestamps: true)
- `server/src/models/Promotion.js`:
  `{ code: String (unique, optional), title: String, description: String default '', discountType: 'fixed'|'percentage'|'coupon', value: Number min 0, minOrderValueGhs: Number min 0 default 0, categories: [String] default [], productIds: [String] default [], startDate: Date, endDate: Date, isActive: Boolean default false }`
  Validation: discountType 'coupon' requires code (regex `/^[A-Z0-9_-]+$/`); 'fixed' or 'percentage' requires value >= 0; percentage value must be <= 100.
- `server/src/models/Banner.js`:
  `{ title: String, description: String default '', image: String default '', ctaText: String default '', destination: String default '', startDate: Date, endDate: Date, isActive: Boolean default false, order: Number default 0 }`
- `server/src/models/StoreSetting.js`:
  `{ key: { type: String, required: true, unique: true, default: 'store-settings' }, storeName: String default 'FASTY Prototype', currency: String default 'GHS', deliveryFeeGhs: Number default 12, isOpen: Boolean default true }`

## Backend files

### Modified
- `server/src/models/Product.js` — add sku, barcode, reserved, lowStockThreshold, image.
- `server/src/repositories/catalogRepository.js` — add:
  - `listAdmin({ search, category })` → all products (active and inactive).
  - `createProduct(input)` (slug auto-generated when missing; validate uniqueness).
  - `updateProduct(id, patch)` (merge patch, save; slug/unique handled by model).
- `server/src/repositories/orderRepository.js` — add `update(id, patch)` (find by id or orderNumber, merge, save). Keep `list`, `findByOrderNumber`, `create`.
- `server/src/repositories/userRepository.js` — add `listAll()` (includes inactive) and `update(id, patch)`.
- `server/src/routes/index.js` — mount new admin routers.
- `server/src/routes/catalogRoutes.js` + `server/src/controllers/catalogController.js` — add public endpoints:
  - `GET /catalog/promotions` → active, non-expired promotions (data list).
  - `GET /catalog/banners` → active, non-expired banners (data list).
- `server/src/controllers/healthController.js` — add 'admin-dashboard' to implementedModules (keep existing).
- `server/src/config/seed.js` — seed at least one sample promotion and banner plus store settings when mongo mode (optional but recommended).

### New
- `server/src/repositories/inventoryRepository.js`:
  - `list()` → all products with availability view (id, name, category, unit, stock, reserved, available, status, lowStock, lowStockThreshold).
  - `getByProductId(id)` → product + availability + recent movements.
  - `adjust(productId, { quantity, reason, note })`:
    - product must exist (else 404),
    - quantity must be an integer (zod) and can be negative,
    - newStock = stock + quantity; if newStock < 0 → ApiError 400 'Stock cannot go negative',
    - if newStock < reserved → ApiError 400 'Cannot reduce stock below the reserved quantity',
    - set product.stock = newStock; create InventoryMovement record (type = quantity > 0 ? 'restock' : 'adjustment', delta = quantity, reason, note).
  - `movementsFor(productId)` → list (newest first).
- `server/src/repositories/promotionRepository.js`: list, create, update, setActive (isActive flip), find by id.
- `server/src/repositories/bannerRepository.js`: same.
- `server/src/repositories/storeSettingRepository.js`: get, update.
- `server/src/schemas/adminSchemas.js`: zod schemas:
  - productCreateSchema: body { name (min 2 max 120), category (min 1 max 60), unit (min 1 max 40), priceGhs (number min 0), stock (int min 0 optional), reserved (int min 0 optional), emoji (string optional), accent (string optional), origin (string optional), description (string optional), image (string optional), sku (string optional), barcode (string optional), isActive (bool optional) }
  - productUpdateSchema: partial of the same (all optional, at least one).
  - productIdParamSchema: params { id }
  - inventoryAdjustSchema: body { quantity: int (may be negative), reason: string min 1 max 80, note?: string max 240 }
  - orderStatusUpdateSchema: body { status: enum of ORDER_STATUSES }
  - promotionCreateSchema / promotionUpdateSchema
  - bannerCreateSchema / bannerUpdateSchema
  - userUpdateSchema: body { isActive: bool }
  - storeSettingsUpdateSchema: body { storeName?, currency?, deliveryFeeGhs?, isOpen? }
- `server/src/controllers/adminController.js` (dashboard stats).
- `server/src/controllers/adminProductController.js`: listAdminProducts, createAdminProduct, getAdminProduct, updateAdminProduct, toggleAdminProduct.
- `server/src/controllers/adminInventoryController.js`: listInventory, getInventory, adjustInventory, listInventoryMovements.
- `server/src/controllers/adminOrderController.js`: listAdminOrders, getAdminOrder, updateAdminOrderStatus.
- `server/src/controllers/adminPromotionController.js`: list, create, update, toggle.
- `server/src/controllers/adminBannerController.js`: list, create, update, toggle.
- `server/src/controllers/adminUserController.js`: list, update (activate/deactivate).
- `server/src/controllers/adminSettingController.js`: get, update.
- `server/src/routes/adminRoutes.js` (mounted at /admin, with `router.use(requireRole('admin'))`):
  - GET /admin/dashboard
  - products: GET /admin/products, POST /admin/products, GET /admin/products/:id, PATCH /admin/products/:id, POST /admin/products/:id/toggle
  - inventory: GET /admin/inventory, GET /admin/inventory/:productId, GET /admin/inventory/:productId/movements, POST /admin/inventory/:productId/adjust
  - orders: GET /admin/orders, GET /admin/orders/:orderNumber, PATCH /admin/orders/:orderNumber
  - promotions: GET /admin/promotions, POST /admin/promotions, GET /admin/promotions/:id, PATCH /admin/promotions/:id, POST /admin/promotions/:id/toggle
  - banners: GET /admin/banners, POST /admin/banners, GET /admin/banners/:id, PATCH /admin/banners/:id, POST /admin/banners/:id/toggle
  - users: GET /admin/users, PATCH /admin/users/:id
  - settings: GET /admin/settings, PATCH /admin/settings

Order status transitions (shared constant in `server/src/config/admin.js`):
```
placed -> confirmed | cancelled
confirmed -> packing | cancelled
packing -> cancelled
out_for_delivery -> cancelled
delivered, cancelled -> (none)
```
Reject with 400 otherwise.

Delivery progression is **rider-controlled**, not admin-driven:

- **Admin** confirms orders, assigns riders from Delivery oversight, monitors progress and
  handles exceptions (delivery issues, cancellation review). Rider assignment stays an admin
  action; it is not automated.
- **Warehouse** claims, picks, packs, marks the order ready and records dispatch handover.
- **Rider** verifies every assigned bag QR (or the legacy order QR), then confirms collection.
  Collection automatically transitions the order to `out_for_delivery` (rider status `collected`,
  `stateVersion` incremented, exactly one `rider_collected` activity entry). Concurrent or
  duplicate collection attempts are rejected and never produce a second transition.
- **Rider** completes delivery with the customer's six-digit PIN, which transitions the order
  to `delivered`. QR verification alone never completes a delivery.
- The admin order-detail page therefore offers **no** manual delivery actions: `Start delivery`
  and `Mark delivered` were removed, and `PATCH /admin/orders/:orderNumber` with
  `out_for_delivery` or `delivered` returns 400
  ("Use the existing warehouse and rider fulfilment workflows to commit or progress delivery").

Order listing filters: `status` (one of the enum values or 'all'), `search` (orderNumber or customerName), `customer` (customerName contains). Query schema: status optional enum, search optional string, customer optional string.

Product list query: search, category.

Inventory list query: search (name/category).

User list query: search (name/email), role (enum or all).

### Dashboard stats computation
Using orderRepository.list() and the product list:
- totalOrders, awaitingProcessing (status 'placed'), inProgress (status in confirmed/packing/out_for_delivery), completed (status 'delivered'), cancelled count.
- totalProducts (all products incl. inactive), lowStockCount (products whose status is not 'in_stock').
- revenue: sum of totalGhs over orders whose status is not 'cancelled' (sample/calculated; flagged via meta.note).
- recentOrders: 5 most recent.
- popularProducts: top 5 by sum of item quantities across non-cancelled orders.
- statusBreakdown: counts per status.
- Note in meta: `{ calculated: true, note: 'Demo statistics are calculated from the prototype data only.' }`

## Frontend files

Modify:
- `client/src/api/endpoints.js` — add admin + storefront-promotion endpoints:
  - getAdminDashboard(token), listAdminProducts({search, category}, token), createAdminProduct(payload, token), updateAdminProduct(id, patch, token), toggleAdminProduct(id, token), listAdminInventory({search}, token), getAdminInventory(id, token), adjustInventory(id, {quantity, reason, note}, token), listInventoryMovements(id, token), listAdminOrders({status, search, customer}, token), getAdminOrder(orderNumber, token), updateOrderStatus(orderNumber, {status}, token), listPromotions(token), createPromotion(payload, token), updatePromotion(id, patch, token), togglePromotion(id, token), listBanners(token), createBanner(payload, token), updateBanner(id, patch, token), toggleBanner(id, token), listAdminUsers(token), updateUser(id, {isActive}, token), getAdminSettings(token), updateAdminSettings(patch, token), getStorefrontPromotions(), getStorefrontBanners().
- `client/src/App.jsx` — add admin routes. Shell selection: if the pathname starts with '/admin', render AdminShell instead of AppShell (keep ScrollManager). Admin routes (all wrapped in RequireAdmin):
  - /admin → AdminDashboardPage
  - /admin/products → AdminProductsPage
  - /admin/products/new → AdminProductFormPage (create)
  - /admin/products/:id → AdminProductDetailPage
  - /admin/products/:id/edit → AdminProductFormPage (edit)
  - /admin/inventory → AdminInventoryPage
  - /admin/orders → AdminOrdersPage
  - /admin/orders/:orderNumber → AdminOrderDetailPage
  - /admin/promotions → AdminPromotionsPage
  - /admin/banners → AdminBannersPage
  - /admin/users → AdminUsersPage
  - /admin/users/:id → AdminUserDetailPage
  - /admin/settings → AdminSettingsPage
- `client/src/components/layout/Header.jsx` — add an "Admin" link in the utility bar (visible always, like the Theme Studio link); the admin area itself enforces access.
- New `client/src/admin/AdminShell.jsx` (sidebar + topbar, responsive: sidebar collapses on small screens via a toggle button), `client/src/admin/RequireAdmin.jsx`, `client/src/admin/AccessDenied.jsx`.
- New pages under `client/src/admin/pages/`:
  - AdminDashboardPage: fetch dashboard via the token from `useTheme()`. Stat cards: Total orders, Awaiting processing, In progress, Completed, Total products, Low-stock products, Revenue (label "Sample revenue (calculated)"), recent orders table, popular products, order status overview. Use existing ui components (Card, Badge, Button, Alert, SectionHeading, Spinner). Handle empty states.
  - AdminProductsPage: search input, category select (from categories endpoint), table of products (name, category, unit, price, stock, status, active toggle, edit/detail links). "Add product" button → /admin/products/new.
  - AdminProductFormPage: used for create (no :id) and edit (:id). Fields: name, category (select from categories + allow custom), unit (select from unit choices), priceGhs, stock, reserved, emoji, accent, origin, description, image, sku, barcode, isActive. Minimal client-side required-field validation; server validates.
  - AdminProductDetailPage: full product info + actions (edit, toggle active).
  - AdminInventoryPage: search, table (product name, available, reserved, status, threshold, low-stock badge), adjust form (quantity input + reason) per product row or a panel; movements list for selected product.
  - AdminOrdersPage: search, status filter select, table (order number, customer, phone, date, items count, total, method, payment method, payment status, status badge). Row click → detail. Status action buttons on detail page.
  - AdminOrderDetailPage: customer info, items table, totals, delivery info, payment info, status timeline/steps, status action buttons (Advance/Confirm/Cancel etc.) based on current status.
  - AdminPromotionsPage: list (code/title/type/value/min order/eligible/products/categories/dates/active), create/edit form (route-based /admin/promotions/new and /admin/promotions/:id/edit reusing a PromotionForm component), toggle buttons.
  - AdminBannersPage: list (title, description, image, cta, destination, dates, active), form route-based, toggle.
  - AdminUsersPage: search, role filter, table (name, email, role, area, phone, active toggle). View account information via /admin/users/:id.
  - AdminUserDetailPage: account info + activate/deactivate action.
  - AdminSettingsPage: form bound to getAdminSettings; inputs storeName, currency (GHS fixed), deliveryFeeGhs, isOpen. Shows note "Demo settings — not production configuration."
- Reuse existing ui components: Button, Card, Badge, Alert, SectionHeading, Spinner; icons from lucide-react; Tailwind theme tokens (bg-surface-card, text-ink, text-brand, border-surface-border, shadow-card, etc.).
- HomePage offers/banner section: render storefront promotions and banners when the data loads (getStorefrontPromotions/getStorefrontBanners); keep all existing markup and strings (tests depend on them) and fall back to the current hardcoded content when the fetch fails.

## Tests

Server: new `server/test/adminApi.test.js` (node:test) covering:
- admin routes without token → 401; with customer token → 403.
- dashboard stats shape (totalOrders >= 0, awaitingProcessing, inProgress, completed, totalProducts, lowStockCount, recentOrders, popularProducts, statusBreakdown).
- product list/create/edit/toggle availability (create with valid payload → 201; duplicate slug → 409; patch name → reflected; toggle isActive false → catalog no longer shows it).
- inventory adjust: valid positive/negative, negative result → 400, quantity below reserved → 400, unknown product → 404, movements recorded.
- orders: list with filter, detail, status transition (placed→confirmed ok; packing→confirmed → 400).
- promotions: create fixed/percentage/coupon (coupon missing code → 400), list, toggle.
- banners: create, list, toggle.
- users: list all incl. inactive; toggle isActive; cannot deactivate self.
- settings: get/patch.
- storefront regression: existing tests unchanged (run all).
- theme presets: all four preset ids present (existing theme test covers).

Client: update `client/test/routes.test.js` ROUTES to include admin routes; assert admin routes render without crashing. Also ensure all four theme presets still render (existing ThemeSwitcher test path).

Do not claim tests passed unless executed.
