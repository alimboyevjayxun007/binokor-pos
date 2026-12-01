import { useState } from 'react';
import type { ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ClipboardList, Minus, Plus } from 'lucide-react';
import {
  Breadcrumb, PageHeader, Button, Card, CardHeader, Tabs,
  Table, Num, Pagination, EmptyState, TableSkeleton,
  Input, Select, MovementTypeBadge, ErrorBlock,
} from '@/shared/ui';
import { getList, apiErrorMessage } from '@/shared/lib/api';
import { formatDate, formatNumber, formatTime, toInputDate } from '@/shared/lib/format';
import { qk } from '@/shared/lib/queryKeys';
import type { MovementType, StockMovement, Warehouse } from '@/shared/types/domain';
import { useDebouncedValue, usePageClamp } from '@/shared/hooks';
import { can, useAuth } from '@/features/auth/auth.store';
import { NewMovementForm } from './NewMovementForm';

const LIMIT = 12;

type MovementTab = 'ALL' | MovementType;

const TABS: { value: MovementTab; label: string }[] = [
  { value: 'ALL', label: 'Barchasi' },
  { value: 'KIRIM', label: 'Kirim' },
  { value: 'CHIQIM', label: 'Chiqim' },
  { value: 'KORREKSIYA', label: 'Korreksiya' },
];

const THIRTY_DAYS_AGO = toInputDate(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000));

export default function MovementsPage() {
  // SEC-05 — permissions are always read from `useAuth()` at render time.
  const user = useAuth((s) => s.user);
  const canCreateMovement = can(user, 'stock_movements.create');

  const [formType, setFormType] = useState<MovementType>('KIRIM');

  const [tab, setTab] = useState<MovementTab>('ALL');
  const [search, setSearch] = useState('');
  const [warehouseFilter, setWarehouseFilter] = useState<number | null>(null);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebouncedValue(search);

  const warehousesQuery = useQuery({
    queryKey: qk.warehouses.list({ limit: 100 }),
    queryFn: () => getList<Warehouse>('/warehouses', { limit: 100 }),
    enabled: can(user, 'warehouses.read'),
  });

  const statsQuery = useQuery({
    queryKey: [...qk.movements.all(), 'stats30', THIRTY_DAYS_AGO],
    queryFn: () => getList<StockMovement>('/stock-movements', { from: THIRTY_DAYS_AGO, limit: 200 }),
  });

  const journalQuery = useQuery({
    queryKey: qk.movements.list({
      type: tab === 'ALL' ? undefined : tab,
      warehouseId: warehouseFilter,
      search: debouncedSearch,
      from: dateFrom,
      to: dateTo,
      page,
      limit: LIMIT,
    }),
    queryFn: () => getList<StockMovement>('/stock-movements', {
      type: tab === 'ALL' ? undefined : tab,
      warehouseId: warehouseFilter ?? undefined,
      search: debouncedSearch || undefined,
      from: dateFrom || undefined,
      to: dateTo || undefined,
      page,
      limit: LIMIT,
    }),
  });

  const statsRows = statsQuery.data?.data ?? [];
  const kirimSum = statsRows.filter((m) => m.type === 'KIRIM').reduce((sum, m) => sum + m.quantity, 0);
  const chiqimSum = statsRows.filter((m) => m.type === 'CHIQIM').reduce((sum, m) => sum + m.quantity, 0);
  const korreksiyaCount = statsRows.filter((m) => m.type === 'KORREKSIYA').length;
  const recordCount30 = statsQuery.data?.meta.total ?? 0;

  const rows = journalQuery.data?.data ?? [];
  const meta = journalQuery.data?.meta;
  const colCount = 7;

  usePageClamp(page, meta, setPage);

  function handleTabChange(value: MovementTab) {
    setTab(value);
    setPage(1);
  }

  function handleSearchChange(event: ChangeEvent<HTMLInputElement>) {
    setSearch(event.target.value);
    setPage(1);
  }

  function handleWarehouseFilterChange(event: ChangeEvent<HTMLSelectElement>) {
    setWarehouseFilter(event.target.value ? Number(event.target.value) : null);
    setPage(1);
  }

  function handleDateFromChange(event: ChangeEvent<HTMLInputElement>) {
    setDateFrom(event.target.value);
    setPage(1);
  }

  function handleDateToChange(event: ChangeEvent<HTMLInputElement>) {
    setDateTo(event.target.value);
    setPage(1);
  }

  return (
    <>
      <Breadcrumb items={[{ label: 'Bosh sahifa', to: '/' }, { label: 'Kirim / Chiqim' }]} />

      <PageHeader
        title="Kirim / Chiqim"
        subtitle={`Ombor harakatlari jurnali · oxirgi 30 kunda ${recordCount30} ta yozuv`}
        actions={
          canCreateMovement ? (
            <>
              <Button variant="secondary" icon={<ClipboardList size={16} />} onClick={() => setFormType('KORREKSIYA')}>
                Korreksiya
              </Button>
              <Button variant="secondary" icon={<Minus size={16} />} onClick={() => setFormType('CHIQIM')}>
                Chiqim
              </Button>
              <Button variant="primary" icon={<Plus size={16} />} onClick={() => setFormType('KIRIM')}>
                Kirim
              </Button>
            </>
          ) : undefined
        }
      />

      <div className={canCreateMovement ? 'grid grid-cols-1 xl:grid-cols-[1fr_352px] gap-5' : 'grid grid-cols-1 gap-5'}>
        {/* CHAP USTUN */}
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="flex items-center gap-2 py-2 px-4" style={{ border: '1px solid var(--border)', borderRadius: 'var(--r-md)', background: 'var(--bg-surface)' }}>
              <span className="t-small muted">Kirim (30 kun)</span>
              <span className="t-body-strong" style={{ color: 'var(--success-500)' }}>+ {formatNumber(kirimSum)} birlik</span>
            </div>
            <div className="flex items-center gap-2 py-2 px-4" style={{ border: '1px solid var(--border)', borderRadius: 'var(--r-md)', background: 'var(--bg-surface)' }}>
              <span className="t-small muted">Chiqim (30 kun)</span>
              <span className="t-body-strong" style={{ color: 'var(--danger-500)' }}>− {formatNumber(chiqimSum)} birlik</span>
            </div>
            <div className="flex items-center gap-2 py-2 px-4" style={{ border: '1px solid var(--border)', borderRadius: 'var(--r-md)', background: 'var(--bg-surface)' }}>
              <span className="t-small muted">Korreksiya</span>
              <span className="t-body-strong" style={{ color: 'var(--warning-600)' }}>{korreksiyaCount} ta</span>
            </div>
          </div>

          <Card>
            <CardHeader
              title="Harakatlar jurnali"
              action={<Tabs items={TABS} value={tab} onChange={handleTabChange} />}
            />

            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-3 flex-wrap">
                <Input
                  style={{ width: 240 }}
                  placeholder="Mahsulot bo'yicha"
                  value={search}
                  onChange={handleSearchChange}
                />
                <Select
                  style={{ width: 180 }}
                  value={warehouseFilter ?? ''}
                  onChange={handleWarehouseFilterChange}
                >
                  <option value="">Barcha omborlar</option>
                  {warehousesQuery.data?.data.map((w) => (
                    <option key={w.id} value={w.id}>{w.name}</option>
                  ))}
                </Select>
                <Input type="date" style={{ width: 150 }} aria-label="Sanadan" value={dateFrom} onChange={handleDateFromChange} />
                <Input type="date" style={{ width: 150 }} aria-label="Sanagacha" value={dateTo} onChange={handleDateToChange} />
              </div>

              {journalQuery.isError ? (
                <ErrorBlock message={apiErrorMessage(journalQuery.error)} onRetry={() => journalQuery.refetch()} />
              ) : (
                <>
                  <Table className="table-fixed">
                    <colgroup>
                      <col style={{ width: '12%' }} />
                      <col style={{ width: '13%' }} />
                      <col style={{ width: '18%' }} />
                      <col style={{ width: '13%' }} />
                      <col style={{ width: '12%' }} />
                      <col style={{ width: '14%' }} />
                      <col style={{ width: '18%' }} />
                    </colgroup>
                    <thead>
                      <tr>
                        <th>Sana</th>
                        <th>Turi</th>
                        <th>Mahsulot</th>
                        <th className="table__num">Miqdor</th>
                        <th>Ombor</th>
                        <th>Xodim</th>
                        <th>Izoh</th>
                      </tr>
                    </thead>
                    {journalQuery.isLoading ? (
                      <TableSkeleton rows={LIMIT} cols={colCount} />
                    ) : (
                      <tbody>
                        {rows.length === 0 ? (
                          <tr>
                            <td colSpan={colCount}>
                              <EmptyState title="Harakat topilmadi" description="Filtr shartlarini o'zgartirib ko'ring." />
                            </td>
                          </tr>
                        ) : rows.map((m) => {
                          // RET-07 — musbat KORREKSIYA (`is_increase=true`) ham "+" bilan ko'rsatiladi.
                          const isIncoming = m.type === 'KIRIM' || (m.type === 'KORREKSIYA' && m.is_increase === true);
                          return (
                            <tr key={m.id}>
                              <td>
                                <div className="flex flex-col gap-0.5">
                                  <span className="t-small">{formatDate(m.created_at)}</span>
                                  <span className="t-caption muted">{formatTime(m.created_at)}</span>
                                </div>
                              </td>
                              <td><MovementTypeBadge value={m.type} /></td>
                              <td className="truncate">
                                <Link
                                  to={`/products/${m.product_id}`}
                                  className="truncate block hover:underline"
                                  style={{ color: 'var(--brand-600)' }}
                                >
                                  {m.product?.name ?? '—'}
                                </Link>
                              </td>
                              <td className="table__num">
                                <Num tone={isIncoming ? 'success' : 'danger'} suffix={m.product?.unit?.short_name}>
                                  {`${isIncoming ? '+' : '−'}${formatNumber(m.quantity)}`}
                                </Num>
                              </td>
                              <td className="truncate">{m.warehouse?.name ?? '—'}</td>
                              <td className="truncate">{m.user?.full_name ?? '—'}</td>
                              <td className="t-small muted truncate">{m.note ?? '—'}</td>
                            </tr>
                          );
                        })}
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
                      itemLabel="harakat"
                    />
                  ) : null}
                </>
              )}
            </div>
          </Card>
        </div>

        {/* Right panel — SEC-05: the new movement form needs `stock_movements.create` */}
        {canCreateMovement ? <NewMovementForm type={formType} onTypeChange={setFormType} /> : null}
      </div>
    </>
  );
}
