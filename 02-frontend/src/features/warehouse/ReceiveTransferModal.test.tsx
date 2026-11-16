/**
 * UX-2-FIX (🔴 1-band) — `ReceiveTransferModal` ochilganda `GET
 * /warehouse-transfers/:id` (tafsilot, `items` bilan) so'ralishi, har bir
 * qator uchun miqdor inputi render bo'lishi, kamaytirilgan miqdor bilan
 * `PATCH .../receive` ga TO'G'RI `items` yuborilishi va ortiqcha miqdor
 * kiritishga yo'l qo'yilmasligi tasdiqlanadi (`ACCEPTANCE.md` RET-06).
 */
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WarehouseTransfer } from '@/shared/types/domain';

const TRANSFER_DETAIL: WarehouseTransfer = {
  id: 7,
  from_warehouse_id: 1,
  to_warehouse_id: 2,
  status: 'YUBORILDI',
  sent_by: 1,
  received_by: null,
  sent_at: '2026-11-01T10:00:00.000Z',
  received_at: null,
  note: null,
  from_warehouse: { id: 1, name: 'Markaziy ombor' },
  to_warehouse: { id: 2, name: 'Filial' },
  sender: { id: 1, full_name: 'Omborchi' },
  receiver: null,
  items: [
    {
      id: 101, transfer_id: 7, product_id: 5, quantity: 20, received_quantity: null,
      product: { id: 5, name: 'Sement M400', sku: 'SM-001', unit: { id: 1, name: 'Qop', short_name: 'qop' } },
    },
  ],
};

// Ro'yxat qatori (`GET /warehouse-transfers`) — real backend kabi `items`
// YO'Q, faqat `item_count` bor (audit topilmasi).
const TRANSFER_ROW: WarehouseTransfer = {
  id: 7,
  from_warehouse_id: 1,
  to_warehouse_id: 2,
  status: 'YUBORILDI',
  sent_by: 1,
  received_by: null,
  sent_at: '2026-11-01T10:00:00.000Z',
  received_at: null,
  note: null,
  from_warehouse: { id: 1, name: 'Markaziy ombor' },
  to_warehouse: { id: 2, name: 'Filial' },
  sender: { id: 1, full_name: 'Omborchi' },
  receiver: null,
  item_count: 1,
};

const { getItemMock, patchItemMock } = vi.hoisted(() => ({
  getItemMock: vi.fn(async (url: string) => {
    if (url === '/warehouse-transfers/7') return TRANSFER_DETAIL;
    throw new Error(`kutilmagan getItem: ${url}`);
  }),
  patchItemMock: vi.fn(async (_url: string, _body?: unknown) => TRANSFER_DETAIL),
}));

vi.mock('@/shared/lib/api', () => ({
  getList: vi.fn(),
  getItem: getItemMock,
  postItem: vi.fn(),
  patchItem: patchItemMock,
  deleteItem: vi.fn(),
  apiErrorMessage: () => 'xato',
  API_BASE_URL: '/api/v1',
  IS_MOCK_MODE: false,
}));

import { ReceiveTransferModal } from './ReceiveTransferModal';

function renderModal(transfer: WarehouseTransfer | null, onClose = vi.fn()) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ReceiveTransferModal transfer={transfer} onClose={onClose} />
    </QueryClientProvider>,
  );
  return { onClose };
}

beforeEach(() => {
  getItemMock.mockClear();
  patchItemMock.mockClear();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('ReceiveTransferModal', () => {
  it('ochilganda tafsilot (`GET /warehouse-transfers/:id`) so\'raladi, ro\'yxat qatorida `items` yo\'q bo\'lsa ham', async () => {
    renderModal(TRANSFER_ROW);

    await waitFor(() => expect(getItemMock).toHaveBeenCalledWith('/warehouse-transfers/7'));
    expect(await screen.findByText('Sement M400')).toBeInTheDocument();
  });

  it('har bir qator uchun miqdor inputi render bo\'ladi (standart qiymat — yuborilgan miqdor)', async () => {
    renderModal(TRANSFER_ROW);

    const input = await screen.findByDisplayValue('20');
    expect(input).toBeInTheDocument();
  });

  it('kamaytirilgan miqdor bilan PATCH ga to\'g\'ri items yuboriladi va yo\'qotish ko\'rsatiladi', async () => {
    renderModal(TRANSFER_ROW);

    const input = await screen.findByDisplayValue('20');
    fireEvent.change(input, { target: { value: '15' } });

    expect(await screen.findByText(/Yo'qotish: 5 dona/)).toBeInTheDocument();

    fireEvent.click(screen.getByText('Qabul qilish'));

    await waitFor(() => expect(patchItemMock).toHaveBeenCalledWith('/warehouse-transfers/7/receive', {
      items: [{ product_id: 5, received_quantity: 15 }],
    }));
  });

  it('ortiqcha miqdor kiritishga yo\'l qo\'yilmaydi (yuborilgan miqdordan oshmaydi)', async () => {
    renderModal(TRANSFER_ROW);

    const input = await screen.findByDisplayValue('20');
    fireEvent.change(input, { target: { value: '999' } });

    // Input `max={item.quantity}` bilan cheklangan — qiymat 20dan oshmaydi.
    expect(await screen.findByDisplayValue('20')).toBeInTheDocument();
  });

  it('transfer tanlanmaganda hech qanday so\'rov yubormaydi', () => {
    renderModal(null);
    expect(getItemMock).not.toHaveBeenCalled();
  });
});
