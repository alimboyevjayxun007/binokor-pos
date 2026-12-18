import { SetMetadata } from '@nestjs/common';

export const ALLOW_WHEN_RESTRICTED_KEY = 'allowWhenRestricted';

/**
 * ADR-16 — marks a route (or a whole controller) that stays reachable while the
 * caller's store is restricted (`stores.access_restricted = true`): `/auth/*`,
 * `/subscription/*`. Every other store route answers 402 `SUBSCRIPTION_REQUIRED`
 * (`SubscriptionGuard`). SUPERADMIN is never restricted.
 */
export const AllowWhenRestricted = () => SetMetadata(ALLOW_WHEN_RESTRICTED_KEY, true);
