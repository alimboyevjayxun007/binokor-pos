/**
 * A 402 SUBSCRIPTION_REQUIRED sends the user to `/subscription` (once: when the
 * page is already open nothing happens, so there is no redirect loop). Users who
 * cannot open that page get a message instead.
 */
import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { onSubscriptionRequired } from '@/shared/lib/subscriptionRequired';
import { toast } from '@/shared/ui/toast.store';
import { useAuth } from '@/features/auth/auth.store';
import { can } from '@/features/auth/permissions';

export function useSubscriptionRedirect(): void {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const user = useAuth((s) => s.user);
  const latest = useRef({ pathname, canRead: can(user, 'subscription.read') });
  const canRead = can(user, 'subscription.read');

  useEffect(() => {
    latest.current = { pathname, canRead };
  }, [pathname, canRead]);

  useEffect(() => {
    onSubscriptionRequired(() => {
      const { pathname: current, canRead } = latest.current;
      if (current.startsWith('/subscription')) return;
      if (canRead) {
        toast.error('Obuna muddati tugagan', "Davom etish uchun obunani to'lang.");
        navigate('/subscription', { replace: true });
      } else {
        toast.error('Obuna muddati tugagan', 'Administratorga murojaat qiling.');
      }
    });
    return () => onSubscriptionRequired(null);
  }, [navigate]);
}
