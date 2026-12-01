/**
 * RET-05 — yangi faktura (nakladnoy) kiritish formasi.
 *
 * `NewMovementForm.tsx` bilan bir xil g'oya (ombor harakati yaratish), lekin
 * bir nechta mahsulot qatori bilan — `NewOrderPage.tsx`dagi savat naqshiga
 * yaqin, faqat bu yerda narx (`purchase_price`) kassir emas, omborchi/menejer
 * tomonidan qo'lda kiritiladi (faktura shartlariga ko'ra farqlanishi mumkin).
 */
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import {
  Button, Field, Input, Select, Textarea, toast,
} from '@/shared/ui';
import { getList, postItem, apiErrorMessage } from '@/shared/lib/api';
import { qk } from '@/shared/lib/queryKeys';
import { can, useAuth } from '@/features/auth/auth.store';
import { formatMoney } from '@/shared/lib/format';
import type { Product, Supply, Warehouse } from '@/shared/types/domain';

interface SupplyLine {
  product_id: number;
  quantity: number;
  purchase_price: number;
}

const EMPTY_LINE: SupplyLine = { product_id: 0, quantity: 0, purchase_price: 0 };

export function NewSupplyForm({
  supplierId, onDone,
}: {
  supplierId: number;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const user = useAuth((s) => s.user);

  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [warehouseId, setWarehouseId] = useState(0);
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<SupplyLine[]>([{ ...EMPTY_LINE }]);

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

  const total = lines.reduce((sum, line) => sum + line.quantity * line.purchase_price, 0);

  function updateLine(index: number, patch: Partial<SupplyLine>) {
    setLines((prev) => prev.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  }
  function addLine() {
    setLines((prev) => [...prev, { ...EMPTY_LINE }]);
  }
  function removeLine(index: number) {
    setLines((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== index) : prev));
  }

  const mutation = useMutation({
    mutationFn: () => postItem<Supply>('/supplies', {
      supplier_id: supplierId,
      warehouse_id: warehouseId,
      invoice_number: invoiceNumber.trim(),
      items: lines
        .filter((l) => l.product_id > 0 && l.quantity > 0)
        .map((l) => ({ product_id: l.product_id, quantity: l.quantity, purchase_price: l.purchase_price })),
      note: note.trim() || undefined,
    }),
    onSuccess: () => {
      toast.success('Faktura saqlandi, ombor qoldig\'i yangilandi');
      void queryClient.invalidateQueries({ queryKey: qk.supplies.all() });
      void queryClient.invalidateQueries({ queryKey: qk.suppliers.all() });
      void queryClient.invalidateQueries({ queryKey: qk.stock.all() });
      void queryClient.invalidateQueries({ queryKey: qk.movements.all() });
      onDone();
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  function handleSubmit() {
    if (!invoiceNumber.trim()) { toast.error("Faktura raqamini kiriting"); return; }
    if (!warehouseId) { toast.error("Ombor tanlang"); return; }
    const validLines = lines.filter((l) => l.product_id > 0 && l.quantity > 0);
    if (validLines.length === 0) { toast.error("Kamida bitta mahsulot qatorini to'ldiring"); return; }
    mutation.mutate();
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Faktura raqami">
          <Input value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} placeholder="NAK-2026-00123" />
        </Field>
        <Field label="Ombor">
          <Select value={warehouseId} onChange={(e) => setWarehouseId(Number(e.target.value))}>
            <option value={0}>Tanlang</option>
            {warehousesQuery.data?.data.map((w) => (
              <option key={w.id} value={w.id}>{w.name}</option>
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
            <Input
              style={{ flex: 1 }}
              type="number"
              step="any"
              placeholder="Narx"
              value={line.purchase_price || ''}
              onChange={(e) => updateLine(index, { purchase_price: Number(e.target.value) || 0 })}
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

      <div className="flex items-center justify-between" style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
        <span className="t-h3">Jami</span>
        <span className="t-h3">{formatMoney(total)}</span>
      </div>

      <Button variant="primary" size="lg" block loading={mutation.isPending} onClick={handleSubmit}>
        Fakturani saqlash
      </Button>
    </div>
  );
}
