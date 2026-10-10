import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '@/features/auth/auth.store';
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

/** Faqat berilgan rollarga ruxsat beradi. */
export function RequireRole({ roles, children }: { roles: UserRole[]; children?: ReactNode }) {
  const user = useAuth((s) => s.user);
  if (!user || !roles.includes(user.role)) {
    return (
      <EmptyState
        icon={<ShieldAlert size={24} />}
        title="Ruxsat yo'q"
        description="Bu bo'limga kirish uchun huquqingiz yetarli emas. Administratorga murojaat qiling."
      />
    );
  }
  return children ? <>{children}</> : <Outlet />;
}
