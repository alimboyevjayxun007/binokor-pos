import { cloneElement, isValidElement } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rolePermissions } from '@/mocks/permissions';
import { useAuth } from '@/features/auth/auth.store';
import type { UserRole } from '@/shared/types/domain';
import type { AbcReport } from './abc.api';
import { buildCsv } from '@/shared/lib/csv';
import { abcCsvColumns } from './abc.util';

const { getItemMock, downloadMock } = vi.hoisted(() => ({
  getItemMock: vi.fn(),
  downloadMock: vi.fn(),
}));

vi.mock('@/shared/lib/api', () => ({
  getItem: getItemMock,
  getList: vi.fn(async () => ({ data: [{ id: 1, name: 'Asosiy ombor' }], meta: { page: 1, limit: 100, total: 1, totalPages: 1 } })),
  postItem: vi.fn(),
  patchItem: vi.fn(),
  deleteItem: vi.fn(),
  apiErrorMessage: () => 'xato',
  API_BASE_URL: '/api/v1',
  IS_MOCK_MODE: false,
}));

vi.mock('@/shared/lib/csv', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/lib/csv')>();
  return { ...actual, downloadCsv: downloadMock };
});

vi.mock('recharts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('recharts')>();
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: ReactNode }) => (
      <div style={{ width: 1600, height: 300 }}>
        {isValidElement(children)
          ? cloneElement(children as ReactElement<{ width: number; height: number }>, { width: 1600, height: 300 })
          : children}
      </div>
    ),
  };
});

import AbcReportPage from './AbcReportPage';

const REPORT: AbcReport = {
  dimension: 'product', metric: 'revenue', from: '2026-09-01', to: '2026-12-01', a_share: 80, b_share: 95, total: 1000,
  items: [
    { key: 'product:1', id: 1, name: 'Sement M400', value: 700, share_pct: 70, cumulative_pct: 70, class: 'A' },
    { key: 'product:2', id: 2, name: 'Armatura', value: 200, share_pct: 20, cumulative_pct: 90, class: 'A' },
    { key: 'product:3', id: 3, name: 'Mix', value: 60, share_pct: 6, cumulative_pct: 96, class: 'B' },
    { key: 'product:4', id: 4, name: 'Mixxona', value: 40, share_pct: 4, cumulative_pct: 100, class: 'C' },
  ],
  summary: {
    A: { count: 2, value: 900, share_pct: 90 },
    B: { count: 1, value: 60, share_pct: 6 },
    C: { count: 1, value: 40, share_pct: 4 },
  },
};

function signIn(role: UserRole) {
  useAuth.setState({
    user: {
      id: 1, full_name: 'T', email: 't@b.uz', role, permissions: rolePermissions(role), phone: null,
      is_active: true, created_at: '', updated_at: '',
    },
    initialized: true,
  });
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter><AbcReportPage /></MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('AbcReportPage', () => {
  beforeEach(() => {
    getItemMock.mockReset();
    downloadMock.mockReset();
    getItemMock.mockResolvedValue(REPORT);
    signIn('ADMIN');
  });
  afterEach(() => useAuth.setState({ user: null, initialized: false }));

  it('renders summary cards, class badges and the table', async () => {
    renderPage();
    expect(await screen.findByText('Sement M400')).toBeInTheDocument();
    expect(within(screen.getByTestId('abc-summary-A')).getByText(/A sinf — 2 ta/)).toBeInTheDocument();
    expect(within(screen.getByTestId('abc-summary-B')).getByText(/B sinf — 1 ta/)).toBeInTheDocument();
    const row = screen.getByText('Mix').closest('tr')!;
    expect(within(row).getByText('B')).toHaveClass('badge--abc-b');
    expect(screen.getByText('Pareto grafigi')).toBeInTheDocument();
    expect(getItemMock).toHaveBeenCalledWith('/reports/abc', expect.objectContaining({
      dimension: 'product', metric: 'revenue', aShare: 80, bShare: 95,
    }));
  });

  it('shows the empty state', async () => {
    getItemMock.mockResolvedValue({ ...REPORT, items: [] });
    renderPage();
    expect(await screen.findByText("Tanlangan davrda ma'lumot topilmadi")).toBeInTheDocument();
  });

  it('shows the error state and retries', async () => {
    getItemMock.mockRejectedValueOnce(new Error('boom'));
    renderPage();
    expect(await screen.findByText("ABC tahlilni yuklab bo'lmadi.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /qayta/i }));
    expect(await screen.findByText('Sement M400')).toBeInTheDocument();
  });

  it('blocks invalid thresholds and re-queries with valid ones', async () => {
    renderPage();
    await screen.findByText('Sement M400');
    const user = userEvent.setup();
    const a = screen.getByLabelText('A chegarasi, %');
    await user.clear(a);
    await user.type(a, '99');
    expect(screen.getByRole('alert')).toHaveTextContent('A chegarasi');
    expect(screen.getByRole('button', { name: "Qo'llash" })).toBeDisabled();
    await user.clear(a);
    await user.type(a, '70');
    await user.click(screen.getByRole('button', { name: "Qo'llash" }));
    await waitFor(() => expect(getItemMock).toHaveBeenLastCalledWith('/reports/abc', expect.objectContaining({ aShare: 70 })));
  });

  it('exports CSV from the loaded rows', async () => {
    renderPage();
    await screen.findByText('Sement M400');
    await userEvent.click(screen.getByRole('button', { name: /CSV yuklab olish/ }));
    expect(downloadMock).toHaveBeenCalledTimes(1);
    const rows = downloadMock.mock.calls[0]![1] as unknown[];
    expect(rows).toHaveLength(4);
  });

  it('hides profit and customer options without reports.stock / customers.read', async () => {
    useAuth.setState({
      user: { ...useAuth.getState().user!, permissions: ['reports.abc'] },
    });
    renderPage();
    await screen.findByText('Sement M400');
    expect(screen.queryByRole('option', { name: 'Foyda' })).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Mijoz' })).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Tushum' })).toBeInTheDocument();
  });

  it('offers profit and customer to ADMIN', async () => {
    renderPage();
    await screen.findByText('Sement M400');
    expect(screen.getByRole('option', { name: 'Foyda' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Mijoz' })).toBeInTheDocument();
  });
});

describe('abc CSV', () => {
  it('starts with a UTF-8 BOM and uses Excel-friendly delimiter and headers', () => {
    const csv = buildCsv(REPORT.items.map((i, k) => ({ ...i, rank: k + 1 })), abcCsvColumns('product', 'revenue'));
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    const lines = csv.slice(1).split('\r\n');
    expect(lines[0]).toBe('№;Mahsulot;Tushum;Ulush, %;Kumulyativ ulush, %;Sinf');
    expect(lines[1]).toBe('1;Sement M400;700;70;70;A');
    expect(lines).toHaveLength(5);
  });
});
