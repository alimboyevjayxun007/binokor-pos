/**
 * RET-06 — filiallararo tovar ko'chirish. `MovementsPage.tsx` bilan bir xil
 * umumiy joylashuv (jurnal + yangi hujjat paneli).
 */
import { useState } from 'react';
import { usePageClamp } from '@/shared/hooks';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import {
  Badge, Breadcrumb, Button, Card, CardHeader, ConfirmModal, EmptyState, ErrorBlock,
  Modal, PageHeader, Pagination, Select, Table, TableSkeleton, TableWrap, toast,
} from '@/shared/ui';
import { getList, patchItem, apiErrorMessage } from '@/shared/lib/api';
import { formatDateTime } from '@/shared/lib/format';
import { qk } from '@/shared/lib/queryKeys';
import {
  TRANSFER_STATUS_BADGE, TRANSFER_STATUS_LABEL,
} from '@/shared/types/domain';
import type { TransferStatus, Warehouse, WarehouseTransfer } from '@/shared/types/domain';
import { canManageStock, useAuth } from '@/features/auth/auth.store';
import { NewTransferForm } from './NewTransferForm';
import { ReceiveTransferModal } from './ReceiveTransferModal';

const LIMIT = 10;

export default function WarehouseTransfersPage() {
  const queryClient = useQueryClient();
  const user = useAuth((s) => s.user);
  // RET-06 — bu modul OMBORCHI uchun ham ochiq (`canManageStock` ADMIN/
  // MENEJER/OMBORCHI), SOTUVCHI uchun yo'q — backend @Roles bilan bir xil.
  const canManage = canManageStock(user);

  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<TransferStatus | ''>('');
  const [createOpen, setCreateOpen] = useState(false);
  const [receiving, setReceiving] = useState<WarehouseTransfer | null>(null);
  const [cancelling, setCancelling] = useState<WarehouseTransfer | null>(null);

  const warehousesQuery = useQuery({
    queryKey: qk.warehouses.list({ limit: 100 }),
    queryFn: () => getList<Warehouse>('/warehouses', { limit: 100 }),
  });

  const transfersQuery = useQuery({
    queryKey: qk.warehouseTransfers.list({ status: statusFilter || undefined, page, limit: LIMIT }),
    queryFn: () => getList<WarehouseTransfer>('/warehouse-transfers', {
      status: statusFilter || undefined, page, limit: LIMIT,
    }),
  });

  const cancelMutation = useMutation({
    mutationFn: (id: number) => patchItem<WarehouseTransfer>(`/warehouse-transfers/${id}/cancel`),
    onSuccess: () => {
      toast.success("Ko'chirish bekor qilindi, tovar omborga qaytdi");
      setCancelling(null);
      void queryClient.invalidateQueries({ queryKey: qk.warehouseTransfers.all() });
      void queryClient.invalidateQueries({ queryKey: qk.stock.all() });
      void queryClient.invalidateQueries({ queryKey: qk.movements.all() });
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  const rows = transfersQuery.data?.data ?? [];
  const meta = transfersQuery.data?.meta;
  const colCount = canManage ? 7 : 6;

  usePageClamp(page, meta, setPage);

  function warehouseName(id: number) {
    return warehousesQuery.data?.data.find((w) => w.id === id)?.name ?? `#${id}`;
  }

  return (
    <>
      <Breadcrumb items={[{ label: 'Bosh sahifa', to: '/' }, { label: "Filiallararo ko'chirish" }]} />

      <PageHeader
        title="Filiallararo tovar ko'chirish"
        subtitle={`Jami ${meta?.total ?? 0} ta hujjat`}
        actions={
          canManage ? (
            <Button variant="primary" icon={<Plus size={18} />} onClick={() => setCreateOpen(true)}>
              Yangi ko'chirish
            </Button>
          ) : undefined
        }
      />

      <Card>
        <CardHeader
          title="Hujjatlar jurnali"
          action={
            <Select
              style={{ width: 200 }}
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value as TransferStatus | ''); setPage(1); }}
            >
              <option value="">Barcha holatlar</option>
              {(Object.keys(TRANSFER_STATUS_LABEL) as TransferStatus[]).map((s) => (
                <option key={s} value={s}>{TRANSFER_STATUS_LABEL[s]}</option>
              ))}
            </Select>
          }
        />

        {transfersQuery.isError ? (
          <ErrorBlock message={apiErrorMessage(transfersQuery.error)} onRetry={() => transfersQuery.refetch()} />
        ) : (
          <>
            {/* UX-2-FIX (🟡 4-band) — `TableWrap` 768px'da jadvalni sahifa
                emas, shu konteyner ICHIDA aylantiradi. */}
            <TableWrap>
            <Table>
              <thead>
                <tr>
                  <th>Sana</th>
                  <th>Qayerdan</th>
                  <th>Qayerga</th>
                  <th>Holat</th>
                  <th>Yuborgan</th>
                  <th>Qabul qilgan</th>
                  {canManage ? <th></th> : null}
                </tr>
              </thead>
              {transfersQuery.isLoading ? (
                <TableSkeleton rows={LIMIT} cols={colCount} />
              ) : (
                <tbody>
                  {rows.length === 0 ? (
                    <tr>
                      <td colSpan={colCount}>
                        <EmptyState title="Hujjat topilmadi" description="Filtr shartlarini o'zgartirib ko'ring." />
                      </td>
                    </tr>
                  ) : rows.map((t) => (
                    <tr key={t.id}>
                      <td className="t-small">{formatDateTime(t.sent_at)}</td>
                      <td>{t.from_warehouse?.name ?? warehouseName(t.from_warehouse_id)}</td>
                      <td>{t.to_warehouse?.name ?? warehouseName(t.to_warehouse_id)}</td>
                      <td><Badge className={TRANSFER_STATUS_BADGE[t.status]}>{TRANSFER_STATUS_LABEL[t.status]}</Badge></td>
                      <td className="truncate">{t.sender?.full_name ?? '—'}</td>
                      <td className="truncate">{t.receiver?.full_name ?? '—'}</td>
                      {canManage ? (
                        <td>
                          {t.status === 'YUBORILDI' ? (
                            <div className="flex items-center gap-2">
                              <Button variant="secondary" size="sm" onClick={() => setReceiving(t)}>Qabul qilish</Button>
                              <Button variant="ghost" size="sm" onClick={() => setCancelling(t)}>Bekor qilish</Button>
                            </div>
                          ) : null}
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              )}
            </Table>
            </TableWrap>

            {meta ? (
              <Pagination
                page={page}
                totalPages={meta.totalPages}
                total={meta.total}
                limit={LIMIT}
                onChange={setPage}
                itemLabel="hujjat"
              />
            ) : null}
          </>
        )}
      </Card>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Yangi ko'chirish" size="lg">
        <NewTransferForm onDone={() => setCreateOpen(false)} />
      </Modal>

      <ReceiveTransferModal
        transfer={receiving}
        onClose={() => setReceiving(null)}
      />

      <ConfirmModal
        open={!!cancelling}
        onClose={() => setCancelling(null)}
        onConfirm={() => cancelling && cancelMutation.mutate(cancelling.id)}
        title="Ko'chirishni bekor qilish"
        description={`#${cancelling?.id} raqamli ko'chirish bekor qilinsinmi? Tovar ${cancelling ? warehouseName(cancelling.from_warehouse_id) : ''} omboriga ortga qaytariladi.`}
        confirmLabel="Bekor qilish"
        loading={cancelMutation.isPending}
      />
    </>
  );
}
