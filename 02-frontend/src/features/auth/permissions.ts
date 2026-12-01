import type { User } from '@/shared/types/domain';
import type { PermissionCode } from '@/shared/types/permissions';

/** Does the user's effective permission list (`GET /auth/me`) contain the code? */
export const can = (user: User | null, code: PermissionCode): boolean =>
  !!user && (user.permissions ?? []).includes(code);
