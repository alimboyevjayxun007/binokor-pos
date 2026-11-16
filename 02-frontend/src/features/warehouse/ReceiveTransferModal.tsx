/**
 * RET-06 — qabul qilish formasi. Har bir qator uchun qabul qilingan
 * miqdorni tahrirlash mumkin (standart — to'liq yuborilgan miqdor); kam
 * kiritilsa farq yo'qotish sifatida qoladi (ACCEPTANCE.md, "chekka
 * holatlar" — qaytarilmaydi).
 *
 * UX-2-FIX (🔴 1-band): `WarehouseTransfersPage`dagi ro'yxat (`GET
 * /warehouse-transfers`) javobida `items` massivi UMUMAN YO'Q — faqat
 * `item_count` bor. Shuning uchun bu modal ochilganda hujjat TAFSILOTINI
 * (`GET /warehouse-transfers/:id`, `items` bilan) alohida so'raydi
 * (`OrderDetailPage.tsx`dagi `enabled: Number.isFinite(id)` naqshi bilan
 * bir xil) — aks holda birorta son-input render qilinmay, tasdiqlanganda
 * bo'sh `{"items":[]}` yuborilib, backend avtomatik TO'LIQ miqdorni qabul
 * qilib qo'yardi (omborchi kam kelgan tovarni hech qachon qayd eta
 * olmasdi).
 */
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, ErrorBlock, Input, LoadingBlock, Modal, toast } from '@/shared/ui';
import { getItem, patchItem, apiErrorMessage } from '@/shared/lib/api';
import { qk } from '@/shared/lib/queryKeys';
import { formatQuantity } from '@/shared/lib/format';
import type { WarehouseTransfer } from '@/shared/types/domain';

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function ReceiveTransferModal({
  transfer, onClose,
}: {
  transfer: WarehouseTransfer | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  // Faqat FOYDALANUVCHI tahrirlagan qatorlarni saqlaydi — tahrirlanmagan
  // qator uchun `item.quantity` (to'liq yuborilgan miqdor) standart bo'ladi
  // (pastdagi render va submit ikkisida ham bir xil fallback). `transfer`
  // o'zgarganda bu holatni effekt orqali qayta sinxronlashtirish SHART
  // emas — bo'sh obyekt har doim to'g'ri standart holatni beradi.
  const [overrides, setOverrides] = useState<Record<number, number>>({});

  const detailQuery = useQuery({
    queryKey: qk.warehouseTransfers.one(transfer?.id ?? 0),
    queryFn: () => getItem<WarehouseTransfer>(`/warehouse-transfers/${transfer!.id}`),
    enabled: !!transfer,
  });
  const items = detailQuery.data?.items ?? [];

  const mutation = useMutation({
    mutationFn: () => patchItem<WarehouseTransfer>(`/warehouse-transfers/${transfer!.id}/receive`, {
      items: items.map((item) => ({
        product_id: item.product_id, received_quantity: overrides[item.product_id] ?? item.quantity,
      })),
    }),
    onSuccess: () => {
      toast.success('Qabul qilindi');
      setOverrides({});
      void queryClient.invalidateQueries({ queryKey: qk.warehouseTransfers.all() });
      void queryClient.invalidateQueries({ queryKey: qk.stock.all() });
      void queryClient.invalidateQueries({ queryKey: qk.movements.all() });
      onClose();
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  // Yuborilgan va qabul qilinadigan (hozirgi tahrirlangan) miqdor farqi —
  // "yo'qotish" sifatida ko'rinadigan bo'lsin (manager talabi, 1-band).
  const totalSent = items.reduce((sum, item) => sum + item.quantity, 0);
  const totalReceiving = items.reduce(
    (sum, item) => sum + (overrides[item.product_id] ?? item.quantity),
    0,
  );
  const totalLoss = round3(totalSent - totalReceiving);

  return (
    <Modal
      open={!!transfer}
      onClose={onClose}
      title={`Ko'chirish #${transfer?.id ?? ''} ni qabul qilish`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Bekor qilish</Button>
          <Button
            variant="primary"
            loading={mutation.isPending}
            disabled={!detailQuery.data || items.length === 0}
            onClick={() => mutation.mutate()}
          >
            Qabul qilish
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {detailQuery.isLoading ? (
          <LoadingBlock label="Hujjat tafsiloti yuklanmoqda..." />
        ) : detailQuery.isError ? (
          <ErrorBlock message={apiErrorMessage(detailQuery.error)} onRetry={() => detailQuery.refetch()} />
        ) : (
          <>
            <p className="t-small muted">
              Agar haqiqiy miqdor kamroq bo'lsa, shu yerda to'g'rilang — farq yo'qotish sifatida qoladi (qaytarilmaydi).
            </p>
            {items.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-3">
                <span className="t-small">{item.product?.name ?? `Mahsulot #${item.product_id}`}</span>
                <div className="flex items-center gap-2">
                  <span className="t-caption muted">
                    {`Yuborilgan: ${formatQuantity(item.quantity, item.product?.unit?.short_name)}`}
                  </span>
                  <Input
                    type="number"
                    min={0}
                    max={item.quantity}
                    step="any"
                    style={{ width: 100 }}
                    value={overrides[item.product_id] ?? item.quantity}
                    onChange={(e) => setOverrides((prev) => ({
                      ...prev,
                      [item.product_id]: Math.max(0, Math.min(item.quantity, Number(e.target.value) || 0)),
                    }))}
                  />
                </div>
              </div>
            ))}
            {totalLoss > 0 ? (
              <p className="t-small" style={{ color: 'var(--danger-500)' }}>
                {`Yo'qotish: ${totalLoss} dona`}
              </p>
            ) : null}
          </>
        )}
      </div>
    </Modal>
  );
}
