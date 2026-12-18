/**
 * Global notice above every store page: the subscription ends within 7 days or
 * the store is restricted. Reads `store_restricted` from `/auth/me` first, so
 * roles without `subscription.read` (who cannot load the subscription) still
 * see that access is closed.
 */
import { Link, useLocation } from 'react-router-dom';
import { TriangleAlert } from 'lucide-react';
import { useAuth } from '@/features/auth/auth.store';
import { can } from '@/features/auth/permissions';
import { useSubscription } from './subscription.api';
import { bannerKind } from './subscription.util';

export function SubscriptionBanner() {
  const user = useAuth((s) => s.user);
  const { pathname } = useLocation();
  const canRead = can(user, 'subscription.read');
  const { data: sub } = useSubscription(canRead && user?.role !== 'SUPERADMIN');

  const kind = bannerKind(sub) ?? (user?.store_restricted ? 'restricted' : null);
  if (!kind || pathname.startsWith('/subscription')) return null;

  return (
    <div className="subscription-banner" role="alert" data-kind={kind}>
      <TriangleAlert size={18} aria-hidden />
      {kind === 'restricted' ? (
        <span>
          Obuna muddati tugagan, do'kon cheklangan.{' '}
          {canRead ? <Link to="/subscription">Obunani to'lash</Link> : "Administratorga murojaat qiling."}
        </span>
      ) : (
        <span>
          Obuna muddati tugashiga {sub?.days_left === 0 ? 'bugun oxirgi kun' : `${sub?.days_left} kun qoldi`}.{' '}
          <Link to="/subscription">Obunani uzaytirish</Link>
        </span>
      )}
    </div>
  );
}
