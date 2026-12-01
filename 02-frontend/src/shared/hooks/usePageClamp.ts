/**
 * Keeps the page number within the last page reported by the server.
 *
 * When the last record(s) of the last page disappear (deleted here or by another
 * user), `meta.totalPages` shrinks while `page` stays put: the server returns an
 * empty list, the table shows its "not found" state and the pager prints a
 * nonsensical range.
 *
 * An effect is appropriate because the change comes from the server (`meta`),
 * not from a user action.
 *
 * `setPage` must be stable (a `useState` setter or a `useCallback`).
 */
import { useEffect } from 'react';
import type { ListMeta } from '@/shared/lib/api';

export function usePageClamp(
  page: number,
  meta: ListMeta | undefined,
  setPage: (value: number) => void,
): void {
  useEffect(() => {
    if (meta && page > meta.totalPages) setPage(meta.totalPages);
  }, [meta, page, setPage]);
}
