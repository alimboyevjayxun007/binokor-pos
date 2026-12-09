import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardList, Minus, Plus } from 'lucide-react';
import {
  Card, CardHeader, Field, Input, Select, Textarea, Button, toast,
} from '@/shared/ui';
import { getList, postItem, apiErrorMessage } from '@/shared/lib/api';
import { qk } from '@/shared/lib/queryKeys';
import { formatMoney, formatNumber } from '@/shared/lib/format';
import type { MovementType, Product, StockMovement, Warehouse } from '@/shared/types/domain';
import type { StockRow } from './warehouse.types';
import { can, useAuth } from '@/features/auth/auth.store';

/**
 * Zod sxemasi — maydonlar POST `/stock-movements` tanasiga mos keladi
 * (brief 6-bo'lim). Select/Input qiymatlari `valueAsNumber` orqali songa
 * aylantiriladi, shu sababli bu yerda faqat chegara tekshiruvlari bor.
 */
const movementSchema = z.object({
  warehouse_id: z.number({ error: 'Ombor tanlanishi shart' }).int().positive({ message: 'Ombor tanlanishi shart' }),
  product_id: z.number({ error: 'Mahsulot tanlanishi shart' }).int().positive({ message: 'Mahsulot tanlanishi shart' }),
  quantity: z.number({ error: 'Miqdor kiritilishi shart' }).positive({ message: "Miqdor noldan katta bo'lishi kerak" }),
  unit_price: z.number({ error: 'Narx kiritilishi shart' }).min(0, "Narx manfiy bo'lishi mumkin emas"),
  note: z.string().optional(),
});

/** RET-07 — KORREKSIYA yo'nalishi: `true`=qoldiqqa qo'shish, `false`=ayirish. */
const CORRECTION_DIRECTIONS = [
  { value: false, label: 'Ayirish (kam chiqdi)' },
  { value: true, label: "Qo'shish (ortiqcha chiqdi)" },
] as const;

type MovementFormValues = z.infer<typeof movementSchema>;

const EMPTY_VALUES: MovementFormValues = {
  warehouse_id: 0, product_id: 0, quantity: 0, unit_price: 0, note: '',
};

export function NewMovementForm({
  type, onTypeChange,
}: {
  type: MovementType;
  onTypeChange: (type: MovementType) => void;
}) {
  const queryClient = useQueryClient();
  const user = useAuth((s) => s.user);
  const canViewStock = can(user, 'stock.read');
  // ADR-12: the warehouse keeper works with quantities only; prices and sums are not his to see or enter.
  const showPrice = user?.role !== 'OMBORCHI';

  // RET-07 — faqat `type==='KORREKSIYA'` da ko'rsatiladi/yuboriladi.
  const [isIncrease, setIsIncrease] = useState(false);

  const {
    register, handleSubmit, control, reset, formState: { errors },
  } = useForm<MovementFormValues>({
    resolver: zodResolver(movementSchema),
    defaultValues: EMPTY_VALUES,
  });

  // `watch()` o'rniga `useWatch` — React Compiler `watch` qaytargan
  // funksiyani memoizatsiya qila olmaydi va eskirgan UI xavfi haqida
  // ogohlantiradi. `useWatch` esa obuna asosida ishlaydi.
  const warehouseId = useWatch({ control, name: 'warehouse_id' });
  const productId = useWatch({ control, name: 'product_id' });
  const quantity = useWatch({ control, name: 'quantity' });
  const unitPrice = useWatch({ control, name: 'unit_price' });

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

  const selectedProduct = productsQuery.data?.data.find((p) => p.id === productId);
  const unitLabel = selectedProduct?.unit?.short_name;

  const stockLookup = useQuery({
    queryKey: [...qk.stock.all(), 'lookup', selectedProduct?.sku],
    queryFn: () => getList<StockRow>('/stock', { search: selectedProduct?.sku, limit: 1 }),
    enabled: canViewStock && Boolean(selectedProduct),
  });

  // RET-07 — KORREKSIYA uchun yo'nalish `isIncrease` orqali aniqlanadi;
  // KIRIM doim qo'shadi, CHIQIM va kamaytiruvchi KORREKSIYA ayiradi.
  const isAdding = type === 'KIRIM' || (type === 'KORREKSIYA' && isIncrease);

  const currentQty = stockLookup.data?.data[0]?.per_warehouse
    .find((p) => p.warehouse_id === warehouseId)?.quantity ?? 0;
  const nextQty = isAdding ? currentQty + (quantity || 0) : currentQty - (quantity || 0);
  // Without the stock balance there is nothing to compare with: the server checks it.
  const showStockHint = canViewStock && Boolean(selectedProduct) && Boolean(warehouseId);
  const insufficient = showStockHint && !isAdding && nextQty < 0;

  const mutation = useMutation({
    mutationFn: (values: MovementFormValues) => postItem<StockMovement>('/stock-movements', {
      product_id: values.product_id,
      warehouse_id: values.warehouse_id,
      type,
      quantity: values.quantity,
      ...(showPrice ? { unit_price: values.unit_price } : {}),
      reference_type: 'MANUAL',
      note: values.note?.trim() || null,
      ...(type === 'KORREKSIYA' ? { is_increase: isIncrease } : {}),
    }),
    onSuccess: () => {
      toast.success('Harakat saqlandi');
      reset(EMPTY_VALUES);
      setIsIncrease(false);
      void queryClient.invalidateQueries({ queryKey: qk.movements.all() });
      void queryClient.invalidateQueries({ queryKey: qk.stock.all() });
      void queryClient.invalidateQueries({ queryKey: qk.products.all() });
    },
    onError: (error) => {
      toast.error(apiErrorMessage(error));
    },
  });

  const onSubmit = (values: MovementFormValues) => {
    if (insufficient) return;
    mutation.mutate(values);
  };

  const actionLabel = type === 'KIRIM' ? 'Kirimni' : type === 'CHIQIM' ? 'Chiqimni' : 'Korreksiyani';

  return (
    <Card className="xl:sticky xl:top-0 self-start">
      <CardHeader title="Yangi harakat qo'shish" />
      <form className="flex flex-col gap-3" onSubmit={handleSubmit(onSubmit)}>
        <div className="flex" style={{ border: '1px solid var(--border)', borderRadius: 'var(--r-md)', overflow: 'hidden' }}>
          <button
            type="button"
            className="flex-1 flex items-center justify-center gap-2"
            style={{
              height: 40,
              fontWeight: 600,
              fontSize: 'var(--fs-body)',
              background: type === 'KIRIM' ? 'var(--success-500)' : 'var(--bg-surface)',
              color: type === 'KIRIM' ? 'var(--neutral-0)' : 'var(--text-primary)',
            }}
            onClick={() => onTypeChange('KIRIM')}
          >
            <Plus size={16} />
            Kirim
          </button>
          <button
            type="button"
            className="flex-1 flex items-center justify-center gap-2"
            style={{
              height: 40,
              fontWeight: 600,
              fontSize: 'var(--fs-body)',
              borderLeft: '1px solid var(--border)',
              background: type === 'CHIQIM' ? 'var(--danger-500)' : 'var(--bg-surface)',
              color: type === 'CHIQIM' ? 'var(--neutral-0)' : 'var(--text-primary)',
            }}
            onClick={() => onTypeChange('CHIQIM')}
          >
            <Minus size={16} />
            Chiqim
          </button>
          <button
            type="button"
            className="flex-1 flex items-center justify-center gap-2"
            style={{
              height: 40,
              fontWeight: 600,
              fontSize: 'var(--fs-body)',
              borderLeft: '1px solid var(--border)',
              background: type === 'KORREKSIYA' ? 'var(--warning-500)' : 'var(--bg-surface)',
              color: type === 'KORREKSIYA' ? 'var(--neutral-0)' : 'var(--text-primary)',
            }}
            onClick={() => onTypeChange('KORREKSIYA')}
          >
            <ClipboardList size={16} />
            Korreksiya
          </button>
        </div>

        {/* RET-07 — inventarizatsiya natijasida musbat (ortiqcha chiqqan)
            yoki manfiy (kam chiqqan) korreksiya tanlanadi. */}
        {type === 'KORREKSIYA' ? (
          <div className="flex" style={{ border: '1px solid var(--border)', borderRadius: 'var(--r-md)', overflow: 'hidden' }}>
            {CORRECTION_DIRECTIONS.map((direction) => (
              <button
                key={String(direction.value)}
                type="button"
                className="flex-1 flex items-center justify-center"
                style={{
                  height: 36,
                  fontSize: 'var(--fs-small)',
                  fontWeight: 600,
                  borderLeft: direction.value ? '1px solid var(--border)' : undefined,
                  background: isIncrease === direction.value ? 'var(--brand-600)' : 'var(--bg-surface)',
                  color: isIncrease === direction.value ? 'var(--neutral-0)' : 'var(--text-primary)',
                }}
                onClick={() => setIsIncrease(direction.value)}
              >
                {direction.label}
              </button>
            ))}
          </div>
        ) : null}

        <Field label="Ombor" error={errors.warehouse_id?.message}>
          <Select invalid={Boolean(errors.warehouse_id)} {...register('warehouse_id', { valueAsNumber: true })}>
            <option value={0}>Tanlang</option>
            {warehousesQuery.data?.data.map((w) => (
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </Select>
        </Field>

        <Field label="Mahsulot" error={errors.product_id?.message}>
          <Select invalid={Boolean(errors.product_id)} {...register('product_id', { valueAsNumber: true })}>
            <option value={0}>Tanlang</option>
            {productsQuery.data?.data.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </Select>
        </Field>

        <Field label="Miqdor" error={errors.quantity?.message}>
          <Input
            type="number"
            step="any"
            suffix={unitLabel}
            invalid={Boolean(errors.quantity)}
            {...register('quantity', { valueAsNumber: true })}
          />
        </Field>

        {showPrice ? (
          <Field label="Birlik narxi" error={errors.unit_price?.message}>
            <Input
              type="number"
              step="any"
              suffix="so'm"
              invalid={Boolean(errors.unit_price)}
              {...register('unit_price', { valueAsNumber: true })}
            />
          </Field>
        ) : null}

        <Field label="Izoh" optional>
          <Textarea rows={2} placeholder="Qo'shimcha izoh..." {...register('note')} />
        </Field>

        <div className="flex flex-col gap-1" style={{ background: 'var(--neutral-50)', borderRadius: 'var(--r-md)', padding: 16 }}>
          <div className="flex items-center justify-between">
            <span className="t-small muted">Miqdor</span>
            <span className="t-small strong">
              {formatNumber(quantity || 0)}
              {unitLabel ? ` ${unitLabel}` : ''}
            </span>
          </div>
          {showPrice ? (
            <>
          <div className="flex items-center justify-between">
            <span className="t-small muted">Birlik narxi</span>
            <span className="t-small strong">{formatMoney(unitPrice || 0)}</span>
          </div>
          <div style={{ borderTop: '1px solid var(--border)', margin: '4px 0' }} />
          <div className="flex items-center justify-between">
            <span className="t-h3">Jami summa</span>
            <span className="t-h3">{formatMoney((quantity || 0) * (unitPrice || 0))}</span>
          </div>
            </>
          ) : null}
        </div>

        {showStockHint ? (
          <p className="t-small muted">
            {'Joriy qoldiq: '}
            <strong>{formatNumber(currentQty)}{unitLabel ? ` ${unitLabel}` : ''}</strong>
            {' → amaldan keyin: '}
            <strong>{formatNumber(nextQty)}{unitLabel ? ` ${unitLabel}` : ''}</strong>
          </p>
        ) : null}

        {insufficient ? (
          <p className="t-small" style={{ color: 'var(--danger-500)' }}>Omborda yetarli qoldiq yo'q</p>
        ) : null}

        <Button type="submit" variant="primary" size="lg" block loading={mutation.isPending} disabled={insufficient}>
          {actionLabel} saqlash
        </Button>
        <Button type="button" variant="ghost" block onClick={() => reset(EMPTY_VALUES)}>
          Tozalash
        </Button>
      </form>
    </Card>
  );
}
