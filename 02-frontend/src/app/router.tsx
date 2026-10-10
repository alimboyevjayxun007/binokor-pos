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
const CustomersPage = lazy(() => import('@/features/customers/CustomersPage'));
const SuppliersPage = lazy(() => import('@/features/suppliers/SuppliersPage'));
const CategoriesPage = lazy(() => import('@/features/categories/CategoriesPage'));
const UsersPage = lazy(() => import('@/features/users/UsersPage'));
const ReportsPage = lazy(() => import('@/features/reports/ReportsPage'));
const ProfilePage = lazy(() => import('@/features/profile/ProfilePage'));
const NotFoundPage = lazy(() => import('./NotFoundPage'));

/** Sahifa yuklanayotganda ko'rsatiladigan oraliq holat. */
const page = (node: React.ReactNode) => (
  <Suspense fallback={<LoadingBlock label="Sahifa yuklanmoqda..." />}>{node}</Suspense>
);

export const router = createBrowserRouter([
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

          { path: 'orders', element: page(<OrdersPage />) },
          { path: 'orders/new', element: page(<NewOrderPage />) },
          { path: 'orders/:id', element: page(<OrderDetailPage />) },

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
            path: 'reports',
            element: <RequireRole roles={['ADMIN', 'MENEJER']}>{page(<ReportsPage />)}</RequireRole>,
          },
          {
            path: 'users',
            element: <RequireRole roles={['ADMIN']}>{page(<UsersPage />)}</RequireRole>,
          },

          { path: 'profile', element: page(<ProfilePage />) },
          { path: '404', element: page(<NotFoundPage />) },
          { path: '*', element: <Navigate to="/404" replace /> },
        ],
      },
    ],
  },
]);
