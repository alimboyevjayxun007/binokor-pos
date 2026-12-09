import { useState } from 'react';
import type { ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ClipboardList, Download, Plus } from 'lucide-react';
import {
  Breadcrumb, PageHeader, Button,
  TableWrap, TableToolbar, Table, Num, Pagination, EmptyState, TableSkeleton,
  Input, Select, StockLevelBadge, ErrorBlock,
} from '@/shared/ui';
import { getItem, getList, apiErrorMessage } from '@/shared/lib/api';
import { formatDate, formatMoney, formatMoneyShort } from '@/shared/lib/format';
import { csvFileName, downloadCsv, type CsvColumn } from '@/shared/lib/csv';
import { qk } from '@/shared/lib/queryKeys';
import type { StockLevel } from '@/shared/types/domain';
import { useDebouncedValue, useNow, usePageClamp } from '@/shared/hooks';
import type { StockRow, StockSummary } from './warehouse.types';
import { can, useAuth } from '@/features/auth/auth.store';

const LIMIT = 12;

type StockLevelFilter = '' | StockLevel;

const LEVEL_OPTIONS: { value: StockLevelFilter; label: string }[] = [
  { value: '', label: 'Barchasi' },
  { value: 'KRITIK', label: 'Kritik' },
  { value: 'KAM', label: 'Kam' },
  { value: 'YETARLI', label: 'Yetarli' },
];

/** Ombor qoldiqlari jadvalining CSV ustunlari. */
const STOCK_CSV: CsvColumn<StockRow>[] = [
  { header: 'SKU', value: (r) => r.sku },
  { header: 'Mahsulot', value: (r) => r.name },
  { header: "O'lchov birligi", value: (r) => r.unit },
  { header: 'Markaziy ombor', value: (r) => r.per_warehouse.find((w) => w.warehouse_id === 1)?.quantity ?? 0 },
  { header: 'Yunusobod filiali', value: (r) => r.per_warehouse.find((w) => w.warehouse_id === 2)?.quantity ?? 0 },
  { header: 'Chilonzor filiali', value: (r) => r.per_warehouse.find((w) => w.warehouse_id === 3)?.quantity ?? 0 },
  { header: 'Jami', value: (r) => r.total },
  { header: 'Minimal qoldiq', value: (r) => r.min_stock },
  { header: 'Holat', value: (r) => r.level },
  { header: 'Qiymat', value: (r) => r.value },
];

export default function StockPage() {
  const user = useAuth((s) => s.user);
  // The button only opens the movement journal, so it needs its read code.
  const canViewMovements = can(user, 'stock_movements.read');
  const [warehouseId, setWarehouseId] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [level, setLevel] = useState<StockLevelFilter>('');
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebouncedValue(search);
  const today = useNow();

  const summaryQuery = useQuery({
    queryKey: [...qk.stock.all(), 'summary', warehouseId],
    queryFn: () => getItem<StockSummary>('/stock/summary', { warehouseId: warehouseId ?? undefined }),
  });

  const stockQuery = useQuery({
    queryKey: qk.stock.list({ warehouseId, search: debouncedSearch, stockLevel: level, page, limit: LIMIT }),
    queryFn: () => getList<StockRow>('/stock', {
      warehouseId: warehouseId ?? undefined,
      search: debouncedSearch || undefined,
      stockLevel: level || undefined,
      page,
      limit: LIMIT,
    }),
  });

  const summary = summaryQuery.data;
  const rows = stockQuery.data?.data ?? [];
  const meta = stockQuery.data?.meta;
  const warehouseColumns = warehouseId
    ? (summary?.warehouses.filter((w) => w.warehouse_id === warehouseId) ?? [])
    : (summary?.warehouses ?? []);
  const colCount = warehouseColumns.length + 5;

  usePageClamp(page, meta, setPage);

  function selectWarehouse(id: number | null) {
    setWarehouseId(id);
    setPage(1);
  }

  function handleSearchChange(event: ChangeEvent<HTMLInputElement>) {
    setSearch(event.target.value);
    setPage(1);
  }

  function handleLevelChange(event: ChangeEvent<HTMLSelectElement>) {
    setLevel(event.target.value as StockLevelFilter);
    setPage(1);
  }

  // ADR-12: money values are omitted for OMBORCHI; hide them rather than show 0.
  const totalValue = summary?.total_value;
  const showValue = rows.length === 0 || rows.some((r) => r.value !== undefined);

  return (
    <>
      <Breadcrumb items={[{ label: 'Bosh sahifa', to: '/' }, { label: 'Ombor qoldiqlari' }]} />

      <PageHeader
        title="Ombor qoldiqlari"
        subtitle={
          summary
            ? `${formatDate(today)} holatiga · ${summary.product_count} ta mahsulot${totalValue !== undefined ? ` · umumiy qiymat ${formatMoney(totalValue)}` : ''}`
            : `${formatDate(today)} holatiga`
        }
        actions={
          <>
            <Button variant="secondary" icon={<ClipboardList size={16} />}>Inventarizatsiya</Button>
            <Button
              variant="secondary"
              icon={<Download size={16} />}
              onClick={() => downloadCsv(csvFileName('ombor-qoldiqlari'), rows, showValue ? STOCK_CSV : STOCK_CSV.filter((c) => c.header !== 'Qiymat'))}
            >
              Eksport
            </Button>
            {canViewMovements ? (
              <Link to="/warehouse/movements">
                <Button variant="primary" icon={<Plus size={16} />}>Kirim qilish</Button>
              </Link>
            ) : null}
          </>
        }
      />

      <div className="flex flex-col gap-2">
        {/* Ombor tanlash */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <button
            type="button"
            className="card text-left w-full"
            style={warehouseId === null ? { borderColor: 'var(--brand-500)', background: 'var(--brand-50)' } : undefined}
            onClick={() => selectWarehouse(null)}
          >
            <div className="flex flex-col gap-1">
              <span className="t-body-strong">Barcha omborlar</span>
              <span className="t-caption muted">{summary?.warehouses.length ?? 0} ta filial</span>
            </div>
            <div className="flex items-start justify-between mt-3">
              <div className="flex flex-col">
                <span className="t-caption muted">Mahsulot</span>
                <span className="t-body-strong">{summary ? `${summary.product_count} ta` : '—'}</span>
              </div>
              {!summary || totalValue !== undefined ? (
                <div className="flex flex-col text-right">
                  <span className="t-caption muted">Qiymat</span>
                  <span
                    className="t-body-strong"
                    title={totalValue !== undefined ? formatMoney(totalValue) : undefined}
                    aria-label={totalValue !== undefined ? `Qiymat: ${formatMoney(totalValue)}` : undefined}
                  >
                    {totalValue !== undefined ? formatMoneyShort(totalValue) : '—'}
                  </span>
                </div>
              ) : null}
            </div>
          </button>

          {summary?.warehouses.map((w) => (
            <button
              key={w.warehouse_id}
              type="button"
              className="card text-left w-full"
              style={warehouseId === w.warehouse_id ? { borderColor: 'var(--brand-500)', background: 'var(--brand-50)' } : undefined}
              onClick={() => selectWarehouse(w.warehouse_id)}
            >
              <div className="flex flex-col gap-1">
                <span className="t-body-strong">{w.name}</span>
                <span className="t-caption muted truncate block">{w.address ?? '—'}</span>
              </div>
              <div className="flex items-start justify-between mt-3">
                <div className="flex flex-col">
                  <span className="t-caption muted">Mahsulot</span>
                  <span className="t-body-strong">{w.product_count} ta</span>
                </div>
                {w.value !== undefined ? (
                  <div className="flex flex-col text-right">
                    <span className="t-caption muted">Qiymat</span>
                    <span
                      className="t-body-strong"
                      title={formatMoney(w.value)}
                      aria-label={`Qiymat: ${formatMoney(w.value)}`}
                    >
                      {formatMoneyShort(w.value)}
                    </span>
                  </div>
                ) : null}
              </div>
            </button>
          ))}
        </div>

        {/* Xulosa */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="flex items-center gap-2 py-2 px-4" style={{ border: '1px solid var(--border)', borderRadius: 'var(--r-md)', background: 'var(--bg-surface)' }}>
            <span className="inline-block" style={{ width: 8, height: 8, borderRadius: 'var(--r-full)', background: 'var(--success-500)', flexShrink: 0 }} />
            <span className="t-small muted">Yetarli qoldiq</span>
            <span className="t-body-strong">{summary?.levels.YETARLI ?? 0} ta mahsulot</span>
          </div>
          <div className="flex items-center gap-2 py-2 px-4" style={{ border: '1px solid var(--border)', borderRadius: 'var(--r-md)', background: 'var(--bg-surface)' }}>
            <span className="inline-block" style={{ width: 8, height: 8, borderRadius: 'var(--r-full)', background: 'var(--warning-500)', flexShrink: 0 }} />
            <span className="t-small muted">Kam qoldiq</span>
            <span className="t-body-strong">{summary?.levels.KAM ?? 0} ta mahsulot</span>
          </div>
          <div className="flex items-center gap-2 py-2 px-4" style={{ border: '1px solid var(--border)', borderRadius: 'var(--r-md)', background: 'var(--bg-surface)' }}>
            <span className="inline-block" style={{ width: 8, height: 8, borderRadius: 'var(--r-full)', background: 'var(--danger-500)', flexShrink: 0 }} />
            <span className="t-small muted">Kritik / tugagan</span>
            <span className="t-body-strong">{summary?.levels.KRITIK ?? 0} ta mahsulot</span>
          </div>
        </div>

        {/* Filtr + jadval */}
        <TableWrap>
          <TableToolbar filters={<span className="t-small muted">{stockQuery.data ? `${stockQuery.data.meta.total} ta natija` : ''}</span>}>
            <div className="flex items-center gap-3">
              <Input
                style={{ width: 280 }}
                placeholder="Mahsulot nomi yoki SKU"
                value={search}
                onChange={handleSearchChange}
              />
              <Select style={{ width: 160 }} value={level} onChange={handleLevelChange}>
                {LEVEL_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </Select>
            </div>
          </TableToolbar>

          {stockQuery.isError ? (
            <ErrorBlock message={apiErrorMessage(stockQuery.error)} onRetry={() => stockQuery.refetch()} />
          ) : (
            <>
              <Table>
                <thead>
                  <tr>
                    <th>Mahsulot</th>
                    <th>SKU</th>
                    {warehouseColumns.map((w) => (
                      <th key={w.warehouse_id} className="table__num">{w.name}</th>
                    ))}
                    <th className="table__num">Jami</th>
                    <th className="table__num">Minimal</th>
                    <th>Holat</th>
                  </tr>
                </thead>
                {stockQuery.isLoading ? (
                  <TableSkeleton rows={LIMIT} cols={colCount} />
                ) : (
                  <tbody>
                    {rows.length === 0 ? (
                      <tr>
                        <td colSpan={colCount}>
                          <EmptyState title="Qoldiq topilmadi" description="Filtr shartlarini o'zgartirib ko'ring." />
                        </td>
                      </tr>
                    ) : rows.map((row) => (
                      <tr key={row.product_id}>
                        <td className="t-body-strong">{row.name}</td>
                        <td>{row.sku}</td>
                        {warehouseColumns.map((w) => {
                          const qty = row.per_warehouse.find((p) => p.warehouse_id === w.warehouse_id)?.quantity ?? 0;
                          return (
                            <td key={w.warehouse_id} className="table__num">
                              <Num value={qty} />
                            </td>
                          );
                        })}
                        <td
                          className="table__num strong"
                          style={row.level === 'KRITIK' ? { color: 'var(--danger-500)' } : undefined}
                        >
                          <Num value={row.total} />
                        </td>
                        <td className="table__num"><Num value={row.min_stock} /></td>
                        <td><StockLevelBadge value={row.level} /></td>
                      </tr>
                    ))}
                  </tbody>
                )}
              </Table>

              {meta ? (
                <Pagination
                  page={page}
                  totalPages={meta.totalPages}
                  total={meta.total}
                  limit={LIMIT}
                  onChange={setPage}
                  itemLabel="mahsulot"
                />
              ) : null}
            </>
          )}
        </TableWrap>
      </div>
    </>
  );
}
