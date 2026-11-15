/**
 * SYS-02 — audit jurnali, TanStack Query hooki.
 *
 * Faqat ADMIN uchun (`GET /audit-logs`, backend `@Roles(ADMIN)` bilan
 * himoyalangan) — boshqa rol bilan chaqirilsa backend 403 qaytaradi.
 */
import { useQuery } from '@tanstack/react-query';
import { getList } from '@/shared/lib/api';
import type { ListParams } from '@/shared/lib/api';
import { qk } from '@/shared/lib/queryKeys';
import type { AuditLog } from '@/shared/types/domain';

export function useAuditLogs(params: ListParams) {
  return useQuery({
    queryKey: qk.auditLogs.list(params),
    queryFn: () => getList<AuditLog>('/audit-logs', params),
    placeholderData: (previous) => previous,
  });
}
