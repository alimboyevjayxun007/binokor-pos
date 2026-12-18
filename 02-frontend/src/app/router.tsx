/**
 * Marshrutlar xaritasi.
 *
 * Sahifalar `lazy` orqali yuklanadi — boshlang'ich bundle kichik qoladi va
 * foydalanuvchi faqat ochgan bo'limini yuklab oladi.
 */
import { lazy, Suspense } from 'react';
import { createBrowserRouter, Navigate } from 'react-router-dom';
import { AppLayout } from './layouts/AppLayout';
import { AuthLayout } from './layouts/AuthLayout';
import { SuperadminLayout } from './layouts/SuperadminLayout';
import { HomeRoute, RequireAuth, RequireGuest, RequirePermission, RequireRole } from './guards';
import { ACCESS, type AccessRule } from '@/features/auth/access';
import { LoadingBlock } from '@/shared/ui';

const LoginPage = lazy(() => import('@/features/auth/LoginPage'));
const RegisterPage = lazy(() => import('@/features/auth/RegisterPage'));
const DashboardPage = lazy(() => import('@/features/dashboard/DashboardPage'));
const ProductsPage = lazy(() => import('@/features/products/ProductsPage'));
const ProductDetailPage = lazy(() => import('@/features/products/ProductDetailPage'));
const StockPage = lazy(() => import('@/features/warehouse/StockPage'));
const MovementsPage = lazy(() => import('@/features/warehouse/MovementsPage'));
const OrdersPage = lazy(() => import('@/features/orders/OrdersPage'));
const NewOrderPage = lazy(() => import('@/features/orders/NewOrderPage'));
const OrderDetailPage = lazy(() => import('@/features/orders/OrderDetailPage'));
// POS-03 (ACCEPTANCE.md, E-bo'lim) — kassa smenasi (X/Z hisobot).
const CashShiftPage = lazy(() => import('@/features/cash-shifts/CashShiftPage'));
// ADR-13 — cash registers and store requisites.
const CashRegistersPage = lazy(() => import('@/features/cash-registers/CashRegistersPage'));
const CustomersPage = lazy(() => import('@/features/customers/CustomersPage'));
const SuppliersPage = lazy(() => import('@/features/suppliers/SuppliersPage'));
const SupplierDetailPage = lazy(() => import('@/features/suppliers/SupplierDetailPage'));
const WarehouseTransfersPage = lazy(() => import('@/features/warehouse/WarehouseTransfersPage'));
const CategoriesPage = lazy(() => import('@/features/categories/CategoriesPage'));
const UsersPage = lazy(() => import('@/features/users/UsersPage'));
const AuditLogsPage = lazy(() => import('@/features/audit-logs/AuditLogsPage'));
const ReportsPage = lazy(() => import('@/features/reports/ReportsPage'));
const AbcReportPage = lazy(() => import('@/features/reports/AbcReportPage'));
const SubscriptionPage = lazy(() => import('@/features/subscription/SubscriptionPage'));
const ProfilePage = lazy(() => import('@/features/profile/ProfilePage'));
const PrivacyPage = lazy(() => import('@/features/legal/PrivacyPage'));
const NotFoundPage = lazy(() => import('./NotFoundPage'));

// SA-08 (ACCEPTANCE-2.md, SA-PANEL-SPEC.md A.3) — superadmin paneli.
const SuperadminStoresPage = lazy(() => import('@/features/superadmin/SuperadminStoresPage'));
const SuperadminStoreDetailPage = lazy(() => import('@/features/superadmin/SuperadminStoreDetailPage'));
const SuperadminUsersPage = lazy(() => import('@/features/superadmin/SuperadminUsersPage'));
const SuperadminUserDetailPage = lazy(() => import('@/features/superadmin/SuperadminUserDetailPage'));
const SuperadminTariffsPage = lazy(() => import('@/features/superadmin/SuperadminTariffsPage'));
const SuperadminSubscriptionsPage = lazy(() => import('@/features/superadmin/SuperadminSubscriptionsPage'));
const SuperadminPaymentsPage = lazy(() => import('@/features/superadmin/SuperadminPaymentsPage'));
const SuperadminAuditPage = lazy(() => import('@/features/superadmin/SuperadminAuditPage'));

/** Sahifa yuklanayotganda ko'rsatiladigan oraliq holat. */
const page = (node: React.ReactNode) => (
  <Suspense fallback={<LoadingBlock label="Sahifa yuklanmoqda..." />}>{node}</Suspense>
);

/** A lazy page behind a permission rule. */
const guarded = (rule: AccessRule, node: React.ReactNode) => (
  <RequirePermission rule={rule}>{page(node)}</RequirePermission>
);

export const router = createBrowserRouter([
  // Maxfiylik siyosati — O'RQ-547. Autentifikatsiya holatidan qat'iy nazar
  // ochiq: `RequireAuth`/`RequireGuest` ostida EMAS, chunki `/login` va
  // `/register` (RequireGuest) hamda kirgan foydalanuvchi (RequireAuth) —
  // ikkisi ham shu sahifani ko'ra olishi kerak.
  { path: '/privacy', element: page(<PrivacyPage />) },
  {
    element: <RequireGuest />,
    children: [
      {
        element: <AuthLayout />,
        children: [
          { path: '/login', element: page(<LoginPage />) },
          { path: '/register', element: page(<RegisterPage />) },
        ],
      },
    ],
  },
  {
    // A.1-A.3 (SA-PANEL-SPEC.md) — superadmin paneli, ALOHIDA marshrut
    // guruhi, `AppLayout` EMAS `SuperadminLayout` ostida (sabab —
    // `SuperadminLayout.tsx` boshidagi izoh: AppLayout ichidagi do'kon-
    // skopli so'rovlar SUPERADMIN uchun har doim 403). `path: '/superadmin'`
    // shu tugunda — pastdagi barcha bolalar yo'llari shunga nisbatan
    // (`stores`, `stores/:id`, ...), index-marshrut `/` bilan
    // TO'QNASHMAYDI. `RequireRole` bu yerda `children` SIZ ishlatiladi —
    // mos kelmasa "Ruxsat yo'q" (`EmptyState`), mos kelsa `<Outlet/>`
    // orqali ichkariga o'tadi (`RequireAuth` bilan BIR XIL uslub,
    // `guards.tsx:27-39`).
    path: '/superadmin',
    element: <RequireRole roles={['SUPERADMIN']} />,
    children: [
      {
        element: <SuperadminLayout />,
        children: [
          { index: true, element: <Navigate to="/superadmin/stores" replace /> },
          { path: 'stores', element: page(<SuperadminStoresPage />) },
          { path: 'stores/:id', element: page(<SuperadminStoreDetailPage />) },
          { path: 'users', element: page(<SuperadminUsersPage />) },
          { path: 'users/:id', element: page(<SuperadminUserDetailPage />) },
          { path: 'audit', element: page(<SuperadminAuditPage />) },
          // ADR-15/16: each screen opens with its own platform permission.
          { path: 'tariffs', element: guarded(ACCESS.tariffs, <SuperadminTariffsPage />) },
          { path: 'subscriptions', element: guarded(ACCESS.subscriptions, <SuperadminSubscriptionsPage />) },
          { path: 'payments', element: guarded(ACCESS.subscriptions, <SuperadminPaymentsPage />) },
        ],
      },
    ],
  },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { index: true, element: <HomeRoute>{page(<DashboardPage />)}</HomeRoute> },

          { path: 'products', element: guarded(ACCESS.products, <ProductsPage />) },
          { path: 'products/:id', element: guarded(ACCESS.products, <ProductDetailPage />) },

          { path: 'warehouse', element: guarded(ACCESS.stock, <StockPage />) },
          { path: 'warehouse/movements', element: guarded(ACCESS.movements, <MovementsPage />) },
          // RET-06
          { path: 'warehouse/transfers', element: guarded(ACCESS.transfers, <WarehouseTransfersPage />) },

          { path: 'orders', element: guarded(ACCESS.orders, <OrdersPage />) },
          // SEC-04/SEC-05 — new sale.
          { path: 'orders/new', element: guarded(ACCESS.newOrder, <NewOrderPage />) },
          { path: 'orders/:id', element: guarded(ACCESS.orders, <OrderDetailPage />) },
          // POS-03
          { path: 'cash-shifts', element: guarded(ACCESS.cashShifts, <CashShiftPage />) },

          { path: 'customers', element: guarded(ACCESS.customers, <CustomersPage />) },

          { path: 'categories', element: guarded(ACCESS.categories, <CategoriesPage />) },
          { path: 'suppliers', element: guarded(ACCESS.suppliers, <SuppliersPage />) },
          // RET-05
          { path: 'suppliers/:id', element: guarded(ACCESS.suppliers, <SupplierDetailPage />) },
          { path: 'reports', element: guarded(ACCESS.reports, <ReportsPage />) },
          { path: 'reports/abc', element: guarded(ACCESS.abcReport, <AbcReportPage />) },
          { path: 'users', element: guarded(ACCESS.users, <UsersPage />) },
          { path: 'cash-registers', element: guarded(ACCESS.cashRegisters, <CashRegistersPage />) },
          { path: 'audit-logs', element: guarded(ACCESS.auditLogs, <AuditLogsPage />) },

          { path: 'subscription', element: guarded(ACCESS.subscription, <SubscriptionPage />) },
          { path: 'profile', element: page(<ProfilePage />) },
          { path: '404', element: page(<NotFoundPage />) },
          { path: '*', element: <Navigate to="/404" replace /> },
        ],
      },
    ],
  },
]);
