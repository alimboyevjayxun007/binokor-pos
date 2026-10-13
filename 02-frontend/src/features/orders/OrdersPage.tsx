/**
 * Sotuvlar ro'yxati — brief 7-bo'lim (08) va `01-figma-dizayn/frames/08-sotuvlar.html`.
 *
 * Status tablari va summa kartalari joriy filtr (ombor/to'lov holati/qidiruv/
 * sana) natijasidan hisoblanadi: `limit=200` bilan alohida "summary" so'rovi
 * yuboriladi (status filtrisiz — tab sonlari uchun), keyin joriy tab bo'yicha
 * mijoz tomonida filtrlanadi. Asosiy jadval o'zining sahifalangan so'rovini
 * ishlatadi.
 */
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Download, Eye, Plus, Printer } from 'lucide-react';
import { getList } from '@/shared/lib/api';
import { formatMoney, formatDate, formatTime } from '@/shared/lib/format';
import { csvFileName, downloadCsv, type CsvColumn } from '@/shared/lib/csv';
import { qk } from '@/shared/lib/queryKeys';
import {
  ORDER_STATUSES, ORDER_STATUS_LABEL, PAYMENT_STATUSES, PAYMENT_STATUS_LABEL,
} from '@/shared/types/domain';
import type { Order, OrderStatus, PaymentStatus, Warehouse } from '@/shared/types/domain';
import {
  Avatar, Breadcrumb, Button, CellMain, EmptyState, ErrorBlock, Input, Num,
  OrderStatusBadge, PageHeader, Pagination, PaymentStatusBadge, RowActions,
  Select, StatBox, Table, TableSkeleton, TableToolbar, TableWrap, Tabs, toast,
} from '@/shared/ui';
import type { TabItem } from '@/shared/ui';
import { useDebouncedValue } from '@/shared/hooks';

type StatusTab = OrderStatus | 'ALL';

const PAGE_SIZE = 10;
const SUMMARY_SIZE = 200;

/** Sotuvlar jadvalining CSV ustunlari. */
const ORDER_CSV: CsvColumn<Order>[] = [
  { header: 'Raqam', value: (o) => o.order_number },
  { header: 'Sana', value: (o) => `${formatDate(o.created_at)} ${formatTime(o.created_at)}` },
  { header: 'Mijoz', value: (o) => o.customer?.full_name },
  { header: 'Ombor', value: (o) => o.warehouse?.name },
  { header: 'Sotuvchi', value: (o) => o.user?.full_name },
  { header: 'Mahsulot soni', value: (o) => o.item_count ?? 0 },
  { header: 'Oraliq summa', value: (o) => o.subtotal },
  { header: 'Chegirma', value: (o) => o.discount },
  { header: 'Jami summa', value: (o) => o.total_amount },
  { header: "To'langan", value: (o) => o.paid_amount },
  { header: 'Holat', value: (o) => ORDER_STATUS_LABEL[o.status] },
  { header: "To'lov holati", value: (o) => PAYMENT_STATUS_LABEL[o.payment_status] },
];

export default function OrdersPage() {
  const [statusTab, setStatusTab] = useState<StatusTab>('ALL');
  const [searchInput, setSearchInput] = useState('');
  const [warehouseId, setWarehouseId] = useState<number | ''>('');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus | ''>('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);

  const search = useDebouncedValue(searchInput, 350);

  function updateFilter(setter: () => void) {
    setter();
    setPage(1);
  }

  const baseFilters = useMemo(
    () => ({
      warehouseId: warehouseId || undefined,
      paymentStatus: paymentStatus || undefined,
      search: search || undefined,
      from: dateFrom || undefined,
      to: dateTo || undefined,
    }),
    [warehouseId, paymentStatus, search, dateFrom, dateTo],
  );

  const summaryParams = useMemo(() => ({ ...baseFilters, limit: SUMMARY_SIZE }), [baseFilters]);
  const summaryQuery = useQuery({
    queryKey: qk.orders.list(summaryParams),
    queryFn: () => getList<Order>('/orders', summaryParams),
  });

  const mainParams = useMemo(
    () => ({
      ...baseFilters,
      status: statusTab === 'ALL' ? undefined : statusTab,
      page,
      limit: PAGE_SIZE,
    }),
    [baseFilters, statusTab, page],
  );
  const mainQuery = useQuery({
    queryKey: qk.orders.list(mainParams),
    queryFn: () => getList<Order>('/orders', mainParams),
  });

  const warehousesQuery = useQuery({
    queryKey: qk.warehouses.list({ limit: 200 }),
    queryFn: () => getList<Warehouse>('/warehouses', { limit: 200 }),
  });
  const warehouses = warehousesQuery.data?.data ?? [];

  // `summaryQuery.data` o'zgarganda qayta hisoblanadi — `?? []` natijasi har
  // render'da yangi massiv bo'lmasin uchun shu yerda bir marta memoized.
  const summaryRows = useMemo(() => summaryQuery.data?.data ?? [], [summaryQuery.data]);

  const tabCounts = useMemo(() => {
    const counts: Record<OrderStatus, number> = {
      YANGI: 0, TASDIQLANGAN: 0, YETKAZILGAN: 0, BEKOR_QILINGAN: 0,
    };
    for (const row of summaryRows) counts[row.status] += 1;
    return counts;
  }, [summaryRows]);

  const filteredSummaryRows = useMemo(
    () => (statusTab === 'ALL' ? summaryRows : summaryRows.filter((o) => o.status === statusTab)),
    [summaryRows, statusTab],
  );

  const jamiSumma = filteredSummaryRows.reduce((sum, o) => sum + o.total_amount, 0);
  const toLanganSumma = filteredSummaryRows.reduce((sum, o) => sum + o.paid_amount, 0);
  const toLanmaganSumma = jamiSumma - toLanganSumma;
  const orderCount = mainQuery.data?.meta.total ?? filteredSummaryRows.length;
  const avgCheck = orderCount > 0 ? jamiSumma / orderCount : 0;

  const tabItems: TabItem<StatusTab>[] = [
    { value: 'ALL', label: 'Barchasi', count: summaryRows.length },
    ...ORDER_STATUSES.map((s) => ({ value: s, label: ORDER_STATUS_LABEL[s], count: tabCounts[s] })),
  ];

  const rows = mainQuery.data?.data ?? [];
  const meta = mainQuery.data?.meta;

  return (
    <>
      <Breadcrumb items={[{ label: 'Bosh sahifa', to: '/' }, { label: 'Sotuvlar' }]} />

      <PageHeader
        title="Sotuvlar"
        subtitle={`${orderCount} ta sotuv · jami ${formatMoney(jamiSumma)}`}
        actions={
          <>
            <Button
              variant="secondary"
              icon={<Download size={16} />}
              onClick={() => downloadCsv(csvFileName('sotuvlar'), rows, ORDER_CSV)}
            >
              Eksport
            </Button>
            <Link to="/orders/new">
              <Button variant="primary" icon={<Plus size={16} />}>Yangi sotuv</Button>
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
        <StatBox label="Jami sotuv" value={jamiSumma} kind="money" />
        <StatBox label="To'langan" value={toLanganSumma} kind="money" tone="success" />
        <StatBox label="To'lanmagan" value={toLanmaganSumma} kind="money" tone="danger" />
        <StatBox label="O'rtacha chek" value={avgCheck} kind="money" />
      </div>

      <Tabs items={tabItems} value={statusTab} onChange={(v) => updateFilter(() => setStatusTab(v))} />

      <TableToolbar
        filters={
          <>
            <Input
              placeholder="Sotuv raqami yoki mijoz"
              value={searchInput}
              onChange={(e) => updateFilter(() => setSearchInput(e.target.value))}
              style={{ width: 280 }}
            />
            <Select
              value={warehouseId}
              onChange={(e) => updateFilter(() => setWarehouseId(e.target.value ? Number(e.target.value) : ''))}
              style={{ width: 180 }}
            >
              <option value="">Barcha omborlar</option>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </Select>
            <Select
              value={paymentStatus}
              onChange={(e) => updateFilter(() => setPaymentStatus(e.target.value as PaymentStatus | ''))}
              style={{ width: 180 }}
            >
              <option value="">Barcha to'lovlar</option>
              {PAYMENT_STATUSES.map((s) => (
                <option key={s} value={s}>{PAYMENT_STATUS_LABEL[s]}</option>
              ))}
            </Select>
            <Input
              type="date"
              value={dateFrom}
              onChange={(e) => updateFilter(() => setDateFrom(e.target.value))}
              aria-label="Sanadan"
              style={{ width: 150 }}
            />
            <Input
              type="date"
              value={dateTo}
              onChange={(e) => updateFilter(() => setDateTo(e.target.value))}
              aria-label="Sanagacha"
              style={{ width: 150 }}
            />
          </>
        }
      />

      <TableWrap>
        <Table>
          <thead>
            <tr>
              <th>Raqam</th>
              <th>Sana</th>
              <th>Mijoz</th>
              <th>Ombor</th>
              <th>Mahsulot</th>
              <th className="table__num">Jami summa</th>
              <th className="table__num">To'landi</th>
              <th>Holat</th>
              <th>To'lov</th>
              <th />
            </tr>
          </thead>
          {mainQuery.isLoading ? (
            <TableSkeleton rows={PAGE_SIZE} cols={10} />
          ) : (
            <tbody>
              {rows.map((o) => {
                const customerName = o.customer?.full_name ?? '—';
                return (
                  <tr key={o.id}>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <Link to={`/orders/${o.id}`} className="t-body-strong">{o.order_number}</Link>
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <div className="col">
                        <span>{formatDate(o.created_at)}</span>
                        <span className="t-caption muted">{formatTime(o.created_at)}</span>
                      </div>
                    </td>
                    <td>
                      <CellMain
                        media={
                          <Avatar
                            name={customerName}
                            size="sm"
                            tone={customerName.startsWith('"') ? 'brand' : 'accent'}
                          />
                        }
                        title={customerName}
                      />
                    </td>
                    <td>{o.warehouse?.name ?? '—'}</td>
                    <td>{o.item_count ?? 0} ta</td>
                    <td className="table__num"><Num>{formatMoney(o.total_amount)}</Num></td>
                    <td className="table__num"><Num>{formatMoney(o.paid_amount)}</Num></td>
                    <td><OrderStatusBadge value={o.status} /></td>
                    <td><PaymentStatusBadge value={o.payment_status} /></td>
                    <td>
                      <RowActions>
                        <Link to={`/orders/${o.id}`} className="icon-btn" aria-label="Tafsilotlar">
                          <Eye size={16} />
                        </Link>
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label="Chop etish"
                          onClick={() => toast.info("Chop etish funksiyasi tez kunda qo'shiladi")}
                        >
                          <Printer size={16} />
                        </button>
                      </RowActions>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          )}
        </Table>

        {mainQuery.isError ? (
          <div className="p-5">
            <ErrorBlock message="Sotuvlar ro'yxatini yuklab bo'lmadi." onRetry={() => mainQuery.refetch()} />
          </div>
        ) : !mainQuery.isLoading && rows.length === 0 ? (
          <EmptyState title="Sotuvlar topilmadi" description="Filtr shartlarini o'zgartirib ko'ring yoki yangi sotuv yarating." />
        ) : null}

        {meta ? (
          <Pagination
            page={meta.page}
            totalPages={meta.totalPages}
            total={meta.total}
            limit={meta.limit}
            onChange={setPage}
            itemLabel="sotuv"
          />
        ) : null}
      </TableWrap>
    </>
  );
}
