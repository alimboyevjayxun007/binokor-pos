import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '@/features/auth/auth.store';
import { hasAccess, homePath, type AccessRule } from '@/features/auth/access';
import type { UserRole } from '@/shared/types/domain';
import { LoadingBlock, EmptyState } from '@/shared/ui';
import { ShieldAlert } from 'lucide-react';

/** Tizimga kirmagan foydalanuvchini `/login` ga yo'naltiradi. */
export function RequireAuth() {
  const { user, initialized } = useAuth();
  const location = useLocation();

  if (!initialized) return <LoadingBlock label="Tizim yuklanmoqda..." />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}

/** Allaqachon kirgan foydalanuvchini auth sahifalaridan boshqaruv paneliga qaytaradi. */
export function RequireGuest() {
  const { user, initialized } = useAuth();
  if (!initialized) return <LoadingBlock label="Tizim yuklanmoqda..." />;
  if (user) return <Navigate to="/" replace />;
  return <Outlet />;
}

function NoAccess() {
  return (
    <EmptyState
      icon={<ShieldAlert size={24} />}
      title="Ruxsat yo'q"
      description="Bu bo'limga kirish uchun huquqingiz yetarli emas. Administratorga murojaat qiling."
    />
  );
}

/** Opens a page only when the effective permissions satisfy its rule. */
export function RequirePermission({ rule, children }: { rule: AccessRule; children: ReactNode }) {
  const user = useAuth((s) => s.user);
  return hasAccess(user, rule) ? <>{children}</> : <NoAccess />;
}

/** `/` is where login lands: send users without the dashboard to their first section. */
export function HomeRoute({ children }: { children: ReactNode }) {
  const user = useAuth((s) => s.user);
  const home = homePath(user);
  return home === '/' ? <>{children}</> : <Navigate to={home} replace />;
}

/** Faqat berilgan rollarga ruxsat beradi. */
export function RequireRole({ roles, children }: { roles: UserRole[]; children?: ReactNode }) {
  const { user, initialized } = useAuth();
  const location = useLocation();
  if (!initialized) return <LoadingBlock label="Tizim yuklanmoqda..." />;
  // A guest gets the login page, not a dead end.
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (!roles.includes(user.role)) return <NoAccess />;
  return children ? <>{children}</> : <Outlet />;
}
