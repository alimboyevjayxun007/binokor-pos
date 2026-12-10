/**
 * ADR-13 — "Kassa apparatlari": list, ADMIN create/edit with printer
 * validation, test print, deactivate, and the store requisites card.
 */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UserRole } from '@/shared/types/domain';
import { useToastStore } from '@/shared/ui';

const { getListMock, getItemMock, postItemMock, patchItemMock } = vi.hoisted(() => {
  const base = {
    warehouse_id: 1, warehouse: null, printer_host: null, printer_port: null, printer_name: null,
    serial_number: null, fiscal_module_number: null, is_active: true, created_at: '', updated_at: '',
  };
  const registers = [
    { ...base, id: 1, name: 'Kassa 1', printer_connection: 'NETWORK', printer_host: '192.168.1.200', printer_port: 9100, paper_width: 80, serial_number: 'ZN-1', fiscal_module_number: 'FM-1' },
    { ...base, id: 2, name: 'Kassa 2', printer_connection: 'USB', printer_name: 'XP_Q260', paper_width: 58 },
    { ...base, id: 3, name: 'Kassa 3', printer_connection: 'BROWSER', paper_width: 80, warehouse_id: 2, warehouse: { id: 2, name: 'Filial (javobdan)' } },
  ];
  const warehouses = [
    { id: 1, name: 'Markaziy ombor', address: null, manager_id: null, is_active: true, created_at: '' },
    { id: 2, name: 'Yunusobod filiali', address: null, manager_id: null, is_active: true, created_at: '' },
  ];
  const page = (data: unknown[]) => ({ data, meta: { page: 1, limit: 200, total: data.length, totalPages: 1 } });
  return {
    getListMock: vi.fn(async (url: string, _params?: unknown) => {
      if (url === '/cash-registers') return page(registers);
      if (url === '/warehouses') return page(warehouses);
      throw new Error(`unexpected getList: ${url}`);
    }),
    getItemMock: vi.fn(async (url: string) => {
      if (url === '/store/requisites') return { legal_name: 'BINOKOR MChJ', inn: '123456789', address: null, phone: null };
      throw new Error(`unexpected getItem: ${url}`);
    }),
    postItemMock: vi.fn(async (_url: string, _body?: unknown) => ({})),
    patchItemMock: vi.fn(async (_url: string, _body?: unknown) => ({})),
  };
});

vi.mock('@/shared/lib/api', () => ({
  getList: getListMock,
  getItem: getItemMock,
  postItem: postItemMock,
  patchItem: patchItemMock,
  deleteItem: vi.fn(),
  // Like the real helper: the server message wins.
  apiErrorMessage: (err: unknown) => (err instanceof Error ? err.message : 'xato'),
  API_BASE_URL: '/api/v1',
  IS_MOCK_MODE: false,
}));

import CashRegistersPage from './CashRegistersPage';
import { useAuth } from '@/features/auth/auth.store';
import { rolePermissions } from '@/mocks/permissions';

function setRole(role: UserRole) {
  useAuth.setState({
    user: { id: 1, full_name: 'Test', email: 't@binokor.uz', role, permissions: rolePermissions(role), phone: null, is_active: true, created_at: '', updated_at: '' },
    initialized: true,
  });
}

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/cash-registers']}>
        <CashRegistersPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const dialog = () => within(screen.getByRole('dialog'));

async function openCreate() {
  const user = userEvent.setup();
  renderPage();
  await screen.findByText('Kassa 1');
  await user.click(screen.getByRole('button', { name: 'Yangi kassa' }));
  return user;
}

beforeEach(() => {
  getListMock.mockClear();
  getItemMock.mockClear();
  postItemMock.mockClear();
  patchItemMock.mockClear();
  setRole('ADMIN');
});

afterEach(() => {
  useAuth.setState({ user: null, initialized: true });
});

describe('CashRegistersPage — ro\'yxat', () => {
  it("kassalar ombor, ulanish, qog'oz va raqamlari bilan ko'rinadi", async () => {
    renderPage();
    expect(await screen.findByText('Kassa 1')).toBeInTheDocument();
    expect(screen.getByText('Tarmoq · 192.168.1.200:9100')).toBeInTheDocument();
    expect(screen.getByText('USB · XP_Q260')).toBeInTheDocument();
    expect(screen.getByText('Brauzer')).toBeInTheDocument();
    expect(screen.getByText('58 mm')).toBeInTheDocument();
    expect(screen.getByText('ZN-1')).toBeInTheDocument();
    expect(screen.getByText('FM-1')).toBeInTheDocument();
    // The `warehouse` relation from the response wins; the list is only a fallback.
    expect(screen.getByRole('cell', { name: 'Filial (javobdan)' })).toBeInTheDocument();
    expect(await screen.findAllByRole('cell', { name: 'Markaziy ombor' })).toHaveLength(2);
  });

  it("ombor filtri va \"nofaollarni ko'rsatish\" so'rovga uzatiladi", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Kassa 1');
    expect(getListMock).toHaveBeenCalledWith('/cash-registers', { limit: 200 });

    await user.click(screen.getByLabelText("Nofaollarni ko'rsatish"));
    await waitFor(() => {
      expect(getListMock).toHaveBeenCalledWith('/cash-registers', { limit: 200, includeInactive: true });
    });

    await screen.findByRole('option', { name: 'Yunusobod filiali' });
    await user.selectOptions(screen.getByLabelText("Ombor bo'yicha filtr"), '2');
    await waitFor(() => {
      expect(getListMock).toHaveBeenCalledWith('/cash-registers', { limit: 200, warehouseId: 2, includeInactive: true });
    });
  });

  it("tarmoq printerini ulash bo'yicha yordam matni ko'rinadi", async () => {
    renderPage();
    expect(await screen.findByText(/odatda/)).toHaveTextContent('9100');
    expect(screen.getByText(/FEED/)).toBeInTheDocument();
  });

  it.each<UserRole>(['MENEJER', 'SOTUVCHI'])("%s kassa yarata va tahrirlay olmaydi", async (role) => {
    setRole(role);
    renderPage();
    await screen.findByText('Kassa 1');
    expect(screen.queryByRole('button', { name: 'Yangi kassa' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tahrirlash' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sinov cheki' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Nofaol qilish' })).not.toBeInTheDocument();
  });
});

describe('CashRegistersPage — ADMIN yaratish/tahrirlash', () => {
  it("tarmoq ulanishida IP majburiy, port 9100 bilan to'ladi va noto'g'ri qiymatlar rad etiladi", async () => {
    const user = await openCreate();
    await user.selectOptions(dialog().getByLabelText('Ombor'), '1');
    await user.type(dialog().getByLabelText('Kassa nomi'), 'Kassa 4');
    await user.selectOptions(dialog().getByLabelText('Printer ulanishi'), 'NETWORK');

    const port = dialog().getByLabelText('Port');
    expect(port).toHaveValue('9100');

    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    expect(await dialog().findByText('Printer IP manzilini kiriting')).toBeInTheDocument();
    expect(postItemMock).not.toHaveBeenCalled();

    await user.type(dialog().getByLabelText('Printer IP manzili'), '999.1.1.1');
    await user.clear(port);
    await user.type(port, '9110');
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    expect(await dialog().findByText(/IP manzil yoki host nomi noto'g'ri/)).toBeInTheDocument();
    expect(dialog().getByText("Port 9100–9109 oralig'ida bo'lishi kerak")).toBeInTheDocument();
    expect(postItemMock).not.toHaveBeenCalled();

    await user.clear(dialog().getByLabelText('Printer IP manzili'));
    await user.type(dialog().getByLabelText('Printer IP manzili'), '192.168.1.50');
    await user.clear(port);
    await user.type(port, '9100');
    await user.type(dialog().getByLabelText(/Kassa zavod raqami/), 'ZN-9');
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));

    await waitFor(() => {
      expect(postItemMock).toHaveBeenCalledWith('/cash-registers', {
        warehouse_id: 1, name: 'Kassa 4', printer_connection: 'NETWORK', printer_host: '192.168.1.50',
        printer_port: 9100, printer_name: null, paper_width: 80, serial_number: 'ZN-9', fiscal_module_number: null,
      });
    });
  });

  it('USB ulanishida tizimdagi printer nomi majburiy', async () => {
    const user = await openCreate();
    await user.selectOptions(dialog().getByLabelText('Ombor'), '1');
    await user.type(dialog().getByLabelText('Kassa nomi'), 'Kassa 5');
    await user.selectOptions(dialog().getByLabelText('Printer ulanishi'), 'USB');
    expect(dialog().queryByLabelText('Port')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    expect(await dialog().findByText('Tizimdagi printer nomini kiriting')).toBeInTheDocument();
    expect(postItemMock).not.toHaveBeenCalled();

    await user.type(dialog().getByLabelText('Printer nomi (tizimdagi)'), 'XP_Q260');
    await user.selectOptions(dialog().getByLabelText("Qog'oz kengligi"), '58');
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    await waitFor(() => {
      expect(postItemMock).toHaveBeenCalledWith('/cash-registers', expect.objectContaining({
        printer_connection: 'USB', printer_name: 'XP_Q260', printer_host: null, printer_port: null, paper_width: 58,
      }));
    });
  });

  it('ombor va nom tanlanmasa saqlanmaydi', async () => {
    const user = await openCreate();
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    expect(await dialog().findByText('Omborni tanlash shart')).toBeInTheDocument();
    expect(dialog().getByText('Kassa nomini kiriting')).toBeInTheDocument();
    expect(postItemMock).not.toHaveBeenCalled();
  });

  it("tahrirlash PATCH yuboradi, ombor o'zgarmaydi", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Kassa 1');
    await user.click(screen.getAllByRole('button', { name: 'Tahrirlash' })[0]!);

    expect(dialog().getByLabelText('Ombor')).toBeDisabled();
    expect(dialog().getByLabelText('Printer IP manzili')).toHaveValue('192.168.1.200');
    await user.clear(dialog().getByLabelText('Kassa nomi'));
    await user.type(dialog().getByLabelText('Kassa nomi'), 'Asosiy kassa');
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));

    await waitFor(() => {
      expect(patchItemMock).toHaveBeenCalledWith('/cash-registers/1', expect.objectContaining({
        name: 'Asosiy kassa', printer_host: '192.168.1.200', printer_port: 9100,
      }));
    });
    expect(patchItemMock.mock.calls[0]?.[1]).not.toHaveProperty('warehouse_id');
  });

  it('"Sinov cheki" faqat tarmoq kassasida va test-print chaqiradi', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Kassa 1');
    const buttons = screen.getAllByRole('button', { name: 'Sinov cheki' });
    expect(buttons).toHaveLength(1);
    await user.click(buttons[0]!);
    await waitFor(() => expect(postItemMock).toHaveBeenCalledWith('/cash-registers/1/test-print'));
  });

  it("sinov cheki 403 bo'lsa server xabari xato toast sifatida chiqadi", async () => {
    const message = "Server orqali sinov cheki bu muhitda o'chirilgan (PRINTER_TEST_ALLOWED_CIDRS)";
    postItemMock.mockRejectedValueOnce(new Error(message));
    useToastStore.setState({ items: [] });
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Kassa 1');
    await user.click(screen.getByRole('button', { name: 'Sinov cheki' }));
    await waitFor(() => {
      expect(useToastStore.getState().items).toContainEqual(expect.objectContaining({ tone: 'danger', title: message }));
    });
    expect(useToastStore.getState().items.some((t) => t.title === 'Sinov cheki yuborildi')).toBe(false);
  });

  it('nofaol qilish tasdiqdan keyin is_active=false yuboradi', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Kassa 1');
    await user.click(screen.getAllByRole('button', { name: 'Nofaol qilish' })[0]!);
    await user.click(dialog().getByRole('button', { name: 'Nofaol qilish' }));
    await waitFor(() => expect(patchItemMock).toHaveBeenCalledWith('/cash-registers/1', { is_active: false }));
  });
});

describe("CashRegistersPage — do'kon rekvizitlari", () => {
  it("STIR 9 yoki 14 raqam bo'lmasa saqlanmaydi, to'g'ri qiymat PATCH qilinadi", async () => {
    const user = userEvent.setup();
    renderPage();
    const inn = await screen.findByLabelText('STIR / PINFL');
    await waitFor(() => expect(inn).toHaveValue('123456789'));

    await user.clear(inn);
    await user.type(inn, '12345');
    await user.click(screen.getByRole('button', { name: 'Rekvizitlarni saqlash' }));
    expect(await screen.findByText("STIR 9 ta, PINFL 14 ta raqamdan iborat bo'lishi kerak")).toBeInTheDocument();

    await user.clear(inn);
    await user.type(inn, '1234567890abcd');
    await user.click(screen.getByRole('button', { name: 'Rekvizitlarni saqlash' }));
    expect(await screen.findByText("STIR 9 ta, PINFL 14 ta raqamdan iborat bo'lishi kerak")).toBeInTheDocument();
    expect(patchItemMock).not.toHaveBeenCalled();

    await user.clear(inn);
    await user.type(inn, '12345678901234');
    await user.type(screen.getByLabelText('Telefon'), 'tel: 90');
    await user.click(screen.getByRole('button', { name: 'Rekvizitlarni saqlash' }));
    expect(await screen.findByText(/Telefon raqami noto'g'ri/)).toBeInTheDocument();
    expect(patchItemMock).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText('Telefon'));
    await user.type(screen.getByLabelText('Telefon'), '+998901234567');
    await user.click(screen.getByRole('button', { name: 'Rekvizitlarni saqlash' }));
    await waitFor(() => {
      expect(patchItemMock).toHaveBeenCalledWith('/store/requisites', {
        legal_name: 'BINOKOR MChJ', inn: '12345678901234', address: null, phone: '+998901234567',
      });
    });
  });

  it("MENEJER rekvizitlarni ko'radi, lekin tahrirlay olmaydi", async () => {
    setRole('MENEJER');
    renderPage();
    const inn = await screen.findByLabelText('STIR / PINFL');
    await waitFor(() => expect(inn).toHaveValue('123456789'));
    expect(inn).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Rekvizitlarni saqlash' })).not.toBeInTheDocument();
  });
});
