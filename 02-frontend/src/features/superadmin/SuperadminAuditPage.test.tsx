/**
 * B.5 (SA-PANEL-SPEC.md) — AUD-02: ikki do'konli fixture, do'kon ustuni/
 * filtri, `store=null` → "Platforma", superadmin-maxsus harakat kodlari
 * badge, marshrut himoyasi. `GET /audit-logs` (ADMIN+SUPERADMIN, 2026-11-27
 * backend yangilanishi) chaqiriladi — alohida `/superadmin/audit` emas.
 */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ListParams } from '@/shared/lib/api';
import type { AuditLog, SuperadminStore, UserRole } from '@/shared/types/domain';

const STORE_A: SuperadminStore = {
  id: 1, name: 'Chilonzor filiali', legal_name: null, inn: null, address: null, phone: null,
  is_active: true, created_at: '', updated_at: '', employee_count: 1, active_warehouse_count: 1, last_sale_at: null,
};
const STORE_B: SuperadminStore = { ...STORE_A, id: 2, name: 'Yunusobod filiali' };

const LOG_STORE_A: AuditLog = {
  id: 1, user_id: 1, user_role: 'ADMIN', action: 'UPDATE', entity: 'products', entity_id: '5',
  method: 'PATCH', path: '/products/5', status_code: 200, ip_address: null, user_agent: null,
  summary: null, old_value: null, new_value: null, created_at: '2026-01-01T00:00:00.000Z',
  store_id: 1, store: { id: 1, name: 'Chilonzor filiali' },
};

const LOG_STORE_B: AuditLog = {
  ...LOG_STORE_A, id: 2, action: 'CREATE', entity: 'orders', store_id: 2, store: { id: 2, name: 'Yunusobod filiali' },
};

const LOG_PLATFORM: AuditLog = {
  id: 3, user_id: 1, user_role: 'SUPERADMIN', action: 'STORE_CREATED', entity: 'superadmin',
  entity_id: '1', method: 'POST', path: '/superadmin/stores', status_code: 201, ip_address: null,
  user_agent: null, summary: null, old_value: null, new_value: null,
  created_at: '2026-01-01T00:00:00.000Z', store_id: null, store: null,
};

function response(rows: AuditLog[]) {
  return { data: rows, meta: { page: 1, limit: 20, total: rows.length, totalPages: 1 } };
}

const { getListMock } = vi.hoisted(() => ({
  getListMock: vi.fn(async (url: string, _params?: Record<string, unknown>) => {
    if (url === '/superadmin/stores') return { data: [STORE_A, STORE_B], meta: { page: 1, limit: 200, total: 2, totalPages: 1 } };
    return response([LOG_STORE_A, LOG_STORE_B, LOG_PLATFORM]);
  }),
}));

vi.mock('@/shared/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/shared/lib/api')>('@/shared/lib/api');
  return { ...actual, getList: getListMock };
});

import SuperadminAuditPage from './SuperadminAuditPage';
import { RequireRole } from '@/app/guards';
import { useAuth } from '@/features/auth/auth.store';

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <SuperadminAuditPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function renderWithRoleGuard(role: UserRole) {
  useAuth.setState({
    user: { id: 1, full_name: 'Test', email: 't@binokor.uz', role, phone: null, is_active: true, created_at: '', updated_at: '' },
    initialized: true,
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <RequireRole roles={['SUPERADMIN']}>
          <SuperadminAuditPage />
        </RequireRole>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => { getListMock.mockClear(); });

describe('SuperadminAuditPage', () => {
  it('ikki do\'konning HAM yozuvlari ro\'yxatda bor', async () => {
    renderPage();
    await screen.findByText('UPDATE');
    expect(screen.getAllByText(/Chilonzor filiali|Yunusobod filiali/).length).toBeGreaterThanOrEqual(2);
  });

  it('store=null yozuv "Platforma" deb ko\'rsatiladi', async () => {
    renderPage();
    const platformRow = (await screen.findByText('STORE_CREATED')).closest('tr')!;
    expect(within(platformRow).getByText('Platforma')).toBeInTheDocument();
  });

  it('superadmin-maxsus harakat kodi "badge--tasdiqlangan" bilan ko\'rsatiladi', async () => {
    renderPage();
    const badge = await screen.findByText('STORE_CREATED');
    expect(badge).toHaveClass('badge--tasdiqlangan');
  });

  it('do\'kon filtri tanlanganda /audit-logs ga ?storeId= parametri yuboriladi', async () => {
    renderPage();
    await screen.findByText('UPDATE');
    const user = userEvent.setup();
    await user.selectOptions(screen.getByLabelText("Do'kon"), '1');
    await waitFor(() => {
      const call = getListMock.mock.calls.find(
        (c) => c[0] === '/audit-logs' && (c[1] as ListParams)?.storeId === '1',
      );
      expect(call).toBeDefined();
    });
  });
});

describe('SuperadminAuditPage — marshrut himoyasi (SA-08)', () => {
  for (const role of ['ADMIN', 'MENEJER', 'OMBORCHI', 'SOTUVCHI'] as const) {
    it(`${role} uchun "Ruxsat yo'q" chiqadi`, () => {
      renderWithRoleGuard(role);
      expect(screen.getByText("Ruxsat yo'q")).toBeInTheDocument();
    });
  }

  it('SUPERADMIN uchun sahifa ochiladi', async () => {
    renderWithRoleGuard('SUPERADMIN');
    expect(await screen.findByText('UPDATE')).toBeInTheDocument();
  });
});
