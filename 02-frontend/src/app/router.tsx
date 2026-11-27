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
import { RequireAuth, RequireGuest, RequireRole } from './guards';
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
const CustomersPage = lazy(() => import('@/features/customers/CustomersPage'));
const SuppliersPage = lazy(() => import('@/features/suppliers/SuppliersPage'));
const SupplierDetailPage = lazy(() => import('@/features/suppliers/SupplierDetailPage'));
const WarehouseTransfersPage = lazy(() => import('@/features/warehouse/WarehouseTransfersPage'));
const CategoriesPage = lazy(() => import('@/features/categories/CategoriesPage'));
const UsersPage = lazy(() => import('@/features/users/UsersPage'));
const AuditLogsPage = lazy(() => import('@/features/audit-logs/AuditLogsPage'));
const ReportsPage = lazy(() => import('@/features/reports/ReportsPage'));
const ProfilePage = lazy(() => import('@/features/profile/ProfilePage'));
const PrivacyPage = lazy(() => import('@/features/legal/PrivacyPage'));
const NotFoundPage = lazy(() => import('./NotFoundPage'));

// SA-08 (ACCEPTANCE-2.md, SA-PANEL-SPEC.md A.3) — superadmin paneli.
const SuperadminStoresPage = lazy(() => import('@/features/superadmin/SuperadminStoresPage'));
const SuperadminStoreDetailPage = lazy(() => import('@/features/superadmin/SuperadminStoreDetailPage'));
const SuperadminUsersPage = lazy(() => import('@/features/superadmin/SuperadminUsersPage'));
const SuperadminUserDetailPage = lazy(() => import('@/features/superadmin/SuperadminUserDetailPage'));
const SuperadminAuditPage = lazy(() => import('@/features/superadmin/SuperadminAuditPage'));

/** Sahifa yuklanayotganda ko'rsatiladigan oraliq holat. */
const page = (node: React.ReactNode) => (
  <Suspense fallback={<LoadingBlock label="Sahifa yuklanmoqda..." />}>{node}</Suspense>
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
          { index: true, element: page(<DashboardPage />) },

          { path: 'products', element: page(<ProductsPage />) },
          { path: 'products/:id', element: page(<ProductDetailPage />) },

          { path: 'warehouse', element: page(<StockPage />) },
          { path: 'warehouse/movements', element: page(<MovementsPage />) },
          {
            // RET-06 — ADMIN, MENEJER, OMBORCHI. SOTUVCHI uchun yo'q (backend @Roles bilan bir xil).
            path: 'warehouse/transfers',
            element: <RequireRole roles={['ADMIN', 'MENEJER', 'OMBORCHI']}>{page(<WarehouseTransfersPage />)}</RequireRole>,
          },

          { path: 'orders', element: page(<OrdersPage />) },
          {
            // SEC-04/SEC-05 — "Yangi sotuv": ADMIN, MENEJER, SOTUVCHI. OMBORCHI chiqarib tashlanadi.
            path: 'orders/new',
            element: <RequireRole roles={['ADMIN', 'MENEJER', 'SOTUVCHI']}>{page(<NewOrderPage />)}</RequireRole>,
          },
          { path: 'orders/:id', element: page(<OrderDetailPage />) },
          {
            // POS-03 — OMBORCHI kassa bilan ishlamaydi (SEC-04 bilan BIR XIL qoida).
            path: 'cash-shifts',
            element: <RequireRole roles={['ADMIN', 'MENEJER', 'SOTUVCHI']}>{page(<CashShiftPage />)}</RequireRole>,
          },

          { path: 'customers', element: page(<CustomersPage />) },

          {
            path: 'categories',
            element: <RequireRole roles={['ADMIN', 'MENEJER']}>{page(<CategoriesPage />)}</RequireRole>,
          },
          {
            path: 'suppliers',
            element: <RequireRole roles={['ADMIN', 'MENEJER']}>{page(<SuppliersPage />)}</RequireRole>,
          },
          {
            // RET-05 — ta'minotchi qarzi/kelish narxi faqat ADMIN/MENEJER (SEC-03 bilan bir xil).
            path: 'suppliers/:id',
            element: <RequireRole roles={['ADMIN', 'MENEJER']}>{page(<SupplierDetailPage />)}</RequireRole>,
          },
          {
            path: 'reports',
            element: <RequireRole roles={['ADMIN', 'MENEJER']}>{page(<ReportsPage />)}</RequireRole>,
          },
          {
            path: 'users',
            element: <RequireRole roles={['ADMIN']}>{page(<UsersPage />)}</RequireRole>,
          },
          {
            path: 'audit-logs',
            element: <RequireRole roles={['ADMIN']}>{page(<AuditLogsPage />)}</RequireRole>,
          },

          { path: 'profile', element: page(<ProfilePage />) },
          { path: '404', element: page(<NotFoundPage />) },
          { path: '*', element: <Navigate to="/404" replace /> },
        ],
      },
    ],
  },
]);
