/**
 * RET-06 — yangi filiallararo ko'chirish formasi. `NewSupplyForm.tsx` bilan
 * bir xil ko'p qatorli (cart) naqsh, lekin narxsiz — bu faqat tovarni bir
 * ombordan ikkinchisiga o'tkazish, narx bu yerda ahamiyatsiz.
 */
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { Button, Field, Input, Select, Textarea, toast } from '@/shared/ui';
import { getList, postItem, apiErrorMessage } from '@/shared/lib/api';
import { qk } from '@/shared/lib/queryKeys';
import { can, useAuth } from '@/features/auth/auth.store';
import type { Product, Warehouse, WarehouseTransfer } from '@/shared/types/domain';

interface TransferLine {
  product_id: number;
  quantity: number;
}

const EMPTY_LINE: TransferLine = { product_id: 0, quantity: 0 };

export function NewTransferForm({ onDone }: { onDone: () => void }) {
  const queryClient = useQueryClient();
  const user = useAuth((s) => s.user);

  const [fromId, setFromId] = useState(0);
  const [toId, setToId] = useState(0);
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<TransferLine[]>([{ ...EMPTY_LINE }]);

  const warehousesQuery = useQuery({
    queryKey: qk.warehouses.list({ limit: 100 }),
    queryFn: () => getList<Warehouse>('/warehouses', { limit: 100 }),
    enabled: can(user, 'warehouses.read'),
  });
  const productsQuery = useQuery({
    queryKey: qk.products.list({ limit: 200 }),
    queryFn: () => getList<Product>('/products', { limit: 200 }),
    enabled: can(user, 'products.read'),
  });

  function updateLine(index: number, patch: Partial<TransferLine>) {
    setLines((prev) => prev.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  }
  function addLine() {
    setLines((prev) => [...prev, { ...EMPTY_LINE }]);
  }
  function removeLine(index: number) {
    setLines((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== index) : prev));
  }

  const mutation = useMutation({
    mutationFn: () => postItem<WarehouseTransfer>('/warehouse-transfers', {
      from_warehouse_id: fromId,
      to_warehouse_id: toId,
      items: lines
        .filter((l) => l.product_id > 0 && l.quantity > 0)
        .map((l) => ({ product_id: l.product_id, quantity: l.quantity })),
      note: note.trim() || undefined,
    }),
    onSuccess: () => {
      toast.success("Ko'chirish yuborildi — tovar yo'lda");
      void queryClient.invalidateQueries({ queryKey: qk.warehouseTransfers.all() });
      void queryClient.invalidateQueries({ queryKey: qk.stock.all() });
      void queryClient.invalidateQueries({ queryKey: qk.movements.all() });
      onDone();
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  function handleSubmit() {
    if (!fromId || !toId) { toast.error("Jo'natuvchi va qabul qiluvchi ombor tanlang"); return; }
    if (fromId === toId) { toast.error("Bir xil ombordan o'ziga ko'chirish mumkin emas"); return; }
    const validLines = lines.filter((l) => l.product_id > 0 && l.quantity > 0);
    if (validLines.length === 0) { toast.error("Kamida bitta mahsulot qatorini to'ldiring"); return; }
    mutation.mutate();
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Jo'natuvchi ombor">
          <Select value={fromId} onChange={(e) => setFromId(Number(e.target.value))}>
            <option value={0}>Tanlang</option>
            {warehousesQuery.data?.data.map((w) => (
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </Select>
        </Field>
        <Field label="Qabul qiluvchi ombor">
          <Select value={toId} onChange={(e) => setToId(Number(e.target.value))}>
            <option value={0}>Tanlang</option>
            {warehousesQuery.data?.data.map((w) => (
              <option key={w.id} value={w.id} disabled={w.id === fromId}>{w.name}</option>
            ))}
          </Select>
        </Field>
      </div>

      <div className="flex flex-col gap-2">
        <span className="t-small strong">Mahsulotlar</span>
        {lines.map((line, index) => (
          <div key={index} className="flex items-center gap-2">
            <Select
              style={{ flex: 2 }}
              value={line.product_id}
              onChange={(e) => updateLine(index, { product_id: Number(e.target.value) })}
            >
              <option value={0}>Mahsulot tanlang</option>
              {productsQuery.data?.data.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </Select>
            <Input
              style={{ flex: 1 }}
              type="number"
              step="any"
              placeholder="Miqdor"
              value={line.quantity || ''}
              onChange={(e) => updateLine(index, { quantity: Number(e.target.value) || 0 })}
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              icon={<Trash2 size={14} />}
              onClick={() => removeLine(index)}
              aria-label="Qatorni o'chirish"
            />
          </div>
        ))}
        <Button type="button" variant="secondary" size="sm" icon={<Plus size={14} />} onClick={addLine}>
          Qator qo'shish
        </Button>
      </div>

      <Field label="Izoh" optional>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
      </Field>

      <Button variant="primary" size="lg" block loading={mutation.isPending} onClick={handleSubmit}>
        Ko'chirishni yuborish
      </Button>
    </div>
  );
}
