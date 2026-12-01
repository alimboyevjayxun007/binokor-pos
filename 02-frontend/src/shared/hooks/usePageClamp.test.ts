import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { usePageClamp } from './usePageClamp';

const meta = (totalPages: number) => ({ page: 1, limit: 10, total: totalPages * 10, totalPages });

describe('usePageClamp', () => {
  it('moves back to the last page when the list shrinks', () => {
    const setPage = vi.fn();
    const { rerender } = renderHook(({ total }) => usePageClamp(3, meta(total), setPage), {
      initialProps: { total: 3 },
    });
    expect(setPage).not.toHaveBeenCalled();

    rerender({ total: 2 });

    expect(setPage).toHaveBeenCalledWith(2);
  });

  it('does nothing before the first response', () => {
    const setPage = vi.fn();
    renderHook(() => usePageClamp(5, undefined, setPage));
    expect(setPage).not.toHaveBeenCalled();
  });
});
