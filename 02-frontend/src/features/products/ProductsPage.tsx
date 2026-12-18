import { useCallback, useMemo, useState } from 'react';
import { useDebouncedValue, usePageClamp } from '@/shared/hooks';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  AlertTriangle, Download, Eye, Package, Pencil, Plus, Search, Trash2,
} from 'lucide-react';
import {
  Breadcrumb, Button, CellMain, Checkbox, ConfirmModal, EmptyState, ErrorBlock,
  Field, Input, Modal, Num, PageHeader, Pagination, RowActions, Select,
  StockLevelBadge, Table, TableSkeleton, TableToolbar, TableWrap, Textarea,
} from '@/shared/ui';
import { apiErrorMessage } from '@/shared/lib/api';
import type { ListParams } from '@/shared/lib/api';
import { formatMoney } from '@/shared/lib/format';
import { isValidMxikCode } from '@/shared/lib/mxik';
import { csvFileName, downloadCsv } from '@/shared/lib/csv';
import { STOCK_LEVEL_LABEL } from '@/shared/types/domain';
import type { Product } from '@/shared/types/domain';
import { can, isManager, useAuth } from '@/features/auth/auth.store';
import {
  useCategories, useCreateProduct, useDeleteProduct, useLowStockCount,
  useProducts, useSuppliers, useUnits, useUpdateProduct,
} from './products.api';
import { toast } from '@/shared/ui/toast.store';
import { productConflict } from './product-conflict';
import type { ProductPayload } from './products.api';
import { buildProductCsv } from './products.csv';

/* ===== Forma validatsiyasi (brief talabiga ko'ra) ===== */

const productSchema = z
  .object({
    name: z.string().trim().min(3, "Mahsulot nomi kamida 3 ta belgidan iborat bo'lishi kerak"),
    sku: z
      .string()
      .trim()
      .min(3, "SKU kamida 3 ta belgidan iborat bo'lishi kerak")
      .regex(/^[A-Z0-9-]+$/i, "SKU faqat lotin harflari, raqam va chiziqchadan iborat bo'lishi kerak"),
    category_id: z.number().int().min(1, "Kategoriyani tanlang"),
    unit_id: z.number().int().min(1, "O'lchov birligini tanlang"),
    supplier_id: z.number().int().min(0),
    purchase_price: z.number().min(0, "Kelish narxi manfiy bo'lishi mumkin emas"),
    sale_price: z.number().min(0, "Sotuv narxi manfiy bo'lishi mumkin emas"),
    min_stock: z.number().min(0, "Minimal qoldiq manfiy bo'lishi mumkin emas"),
    description: z.string(),
    is_active: z.boolean(),
    // POS-04 (ACCEPTANCE.md, E-bo'lim) — MXIK/IKPU kodi majburiy EMAS, lekin
    // kiritilsa aniq 17 raqam bo'lishi SHART (bo'sh satr ham qabul qilinadi
    // — "to'ldirilmagan" holati).
    mxik_code: z.string().trim().refine(isValidMxikCode, "MXIK kodi aniq 17 raqamdan iborat bo'lishi kerak"),
    package_code: z.string().trim().max(10, "O'ram kodi 10 belgidan oshmasligi kerak"),
    vat_percent: z.number().min(0, "QQS stavkasi manfiy bo'lishi mumkin emas").max(100, "QQS stavkasi 100% dan oshmasligi kerak"),
    price_includes_vat: z.boolean(),
    // POS-01 (ACCEPTANCE.md, E-bo'lim) — shtrix-kod majburiy EMAS (bo'sh
    // satr ham qabul qilinadi, "hali kiritilmagan" holati).
    barcode: z.string().trim().max(64, "Shtrix-kod 64 belgidan oshmasligi kerak"),
  })
  .refine((data) => data.sale_price >= data.purchase_price, {
    message: 'Sotuv narxi kelish narxidan past',
    path: ['sale_price'],
  });

type ProductFormValues = z.infer<typeof productSchema>;

const EMPTY_FORM: ProductFormValues = {
  name: '',
  sku: '',
  category_id: 0,
  unit_id: 0,
  supplier_id: 0,
  purchase_price: 0,
  sale_price: 0,
  min_stock: 0,
  description: '',
  is_active: true,
  mxik_code: '',
  package_code: '',
  // POS-04 — standart QQS stavkasi (backend `TAX_DEFAULT_VAT_PERCENT`, hozir 12%)
  // — forma qiymati bilan bir xil, mos kelmasa xodim o'zi o'zgartiradi.
  vat_percent: 12,
  price_includes_vat: true,
  barcode: '',
};

const PAGE_SIZE = 10;

/** Select options plus the currently assigned one, if the list does not have it. */
function withCurrent<T extends { id: number; name: string }>(
  options: T[] | undefined,
  current: { id: number; name: string } | null | undefined,
): { id: number; name: string }[] {
  const list: { id: number; name: string }[] = options ?? [];
  if (!current || list.some((option) => option.id === current.id)) return list;
  return [...list, current];
}

export default function ProductsPage() {
  const navigate = useNavigate();
  // SEC-05 — permissions are always read from `useAuth()` at render time (never
  // a cached value), hence at component level.
  const user = useAuth((s) => s.user);
  const canCreate = can(user, 'products.create');
  const canUpdate = can(user, 'products.update');
  const canDelete = can(user, 'products.delete');
  // Field-level: only managers receive and export the purchase price.
  const canExportPurchasePrice = isManager(user);

  /* ----- Filtrlar va sahifa — URL da saqlanadi ----- */
  /**
   * NUQSON: ilgari bu holat `useState`da edi. Xodim 5-sahifadagi mahsulotni
   * ochib, brauzerning "ortga" tugmasini bossa, ro'yxat 1-sahifadan ochilardi
   * va tanlangan filtrlar ham yo'qolardi — ya'ni har safar qaytadan qidirishga
   * to'g'ri kelardi. Endi holat `/products?page=5&search=sement` ko'rinishida
   * URL da yashaydi: "ortga" qaytish ham, sahifani yangilash (F5) ham, havolani
   * hamkasbga yuborish ham AYNAN o'sha ko'rinishni tiklaydi.
   */
  const [searchParams, setSearchParams] = useSearchParams();
  const search = searchParams.get('search') ?? '';
  const categoryId = searchParams.get('categoryId') ?? '';
  const stockLevel = searchParams.get('stockLevel') ?? '';
  const isActive = searchParams.get('isActive') ?? '';
  // Qo'lda buzib yozilgan `?page=abc` yoki `?page=-3` — 1 deb qabul qilinadi
  // (yuqori chegara `meta.totalPages` bo'yicha quyida tekshiriladi).
  const page = Math.max(1, Math.trunc(Number(searchParams.get('page'))) || 1);

  /**
   * Bo'sh qiymatli parametr URL ga YOZILMAYDI (`?search=&categoryId=` kabi
   * axlat qolmasligi uchun). `replace: true` — qidiruvda har bosilgan harf
   * tarixga alohida yozuv qo'shib, "ortga" tugmasini ishlatib bo'lmas holga
   * keltirmasligi uchun; `/products` yozuvining o'zi esa doimo eng oxirgi
   * holatni ushlab turadi.
   *
   * `useCallback` — `setPage` quyidagi `useEffect`ga bog'liqlik sifatida
   * tushadi, shuning uchun u har renderda qaytadan yaratilmasligi kerak.
   */
  const setParams = useCallback(
    (changes: Record<string, string>) => {
      setSearchParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          for (const [key, value] of Object.entries(changes)) {
            if (value) next.set(key, value);
            else next.delete(key);
          }
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const setPage = useCallback(
    (value: number) => setParams({ page: value > 1 ? String(value) : '' }),
    [setParams],
  );

  const debouncedSearch = useDebouncedValue(search.trim(), 350);

  // Filtr o'zgarganda birinchi sahifaga qaytamiz (`page` ni URL dan olib
  // tashlaymiz). Buni effekt bilan emas, o'zgarish sodir bo'lgan joyda
  // bajaramiz — shunda ortiqcha render bo'lmaydi.
  const onFilterChange = (key: 'search' | 'categoryId' | 'stockLevel' | 'isActive') => (value: string) => {
    setParams({ [key]: value, page: '' });
  };

  const params = useMemo<ListParams>(
    () => ({
      page,
      limit: PAGE_SIZE,
      ...(debouncedSearch ? { search: debouncedSearch } : {}),
      ...(categoryId ? { categoryId: Number(categoryId) } : {}),
      ...(stockLevel ? { stockLevel } : {}),
      ...(isActive ? { isActive: isActive === 'true' } : {}),
    }),
    [page, debouncedSearch, categoryId, stockLevel, isActive],
  );

  const { data, isLoading, isError, error, refetch } = useProducts(params);
  const { data: categories } = useCategories(can(user, 'categories.read'));
  const { data: units } = useUnits();
  const { data: suppliers } = useSuppliers(can(user, 'suppliers.read'));
  const { data: lowStockCount } = useLowStockCount();

  const createMutation = useCreateProduct();
  const updateMutation = useUpdateProduct();
  const deleteMutation = useDeleteProduct();

  /* ----- Mahsulot forma modali ----- */
  const [formOpen, setFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);

  const form = useForm<ProductFormValues>({
    resolver: zodResolver(productSchema),
    defaultValues: EMPTY_FORM,
  });

  // `useWatch` instead of `form.watch`: the latter opts the component out of memoization.
  const mxikCode = useWatch({ control: form.control, name: 'mxik_code' });

  // The backend removes the purchase price for some roles: hide the input and
  // leave the stored value untouched.
  const purchasePriceHidden = editingProduct !== null && editingProduct.purchase_price == null;
  // Keep the product's current choices selectable when a list is not available.
  const categoryOptions = withCurrent(categories, editingProduct?.category);
  const supplierOptions = withCurrent(suppliers, editingProduct?.supplier);

  function openCreate() {
    setEditingProduct(null);
    form.reset(EMPTY_FORM);
    setFormOpen(true);
  }

  function openEdit(product: Product) {
    setEditingProduct(product);
    form.reset({
      name: product.name,
      sku: product.sku,
      category_id: product.category_id,
      unit_id: product.unit_id,
      supplier_id: product.supplier_id ?? 0,
      purchase_price: product.purchase_price ?? 0,
      sale_price: product.sale_price,
      min_stock: product.min_stock,
      description: product.description ?? '',
      is_active: product.is_active,
      mxik_code: product.mxik_code ?? '',
      package_code: product.package_code ?? '',
      vat_percent: product.vat_percent ?? 12,
      price_includes_vat: product.price_includes_vat ?? true,
      barcode: product.barcode ?? '',
    });
    setFormOpen(true);
  }

  const onSubmit = form.handleSubmit((values) => {
    const payload: ProductPayload = {
      name: values.name.trim(),
      sku: values.sku.trim(),
      category_id: values.category_id,
      unit_id: values.unit_id,
      supplier_id: values.supplier_id > 0 ? values.supplier_id : null,
      ...(purchasePriceHidden ? {} : { purchase_price: values.purchase_price }),
      sale_price: values.sale_price,
      min_stock: values.min_stock,
      description: values.description.trim() ? values.description.trim() : null,
      is_active: values.is_active,
      mxik_code: values.mxik_code.trim() ? values.mxik_code.trim() : null,
      package_code: values.package_code.trim() ? values.package_code.trim() : null,
      vat_percent: values.vat_percent,
      price_includes_vat: values.price_includes_vat,
      barcode: values.barcode.trim() ? values.barcode.trim() : null,
    };

    const onError = (mutationError: unknown) => {
      if (axios.isAxiosError(mutationError) && mutationError.response?.status === 409) {
        const message = apiErrorMessage(mutationError);
        // A 409 is not always an SKU clash: the tariff limit and a duplicate barcode land here too.
        const kind = productConflict(mutationError.response.data?.code, message);
        if (kind === 'tariff') toast.error(message);
        else form.setError(kind, { message });
      }
    };

    if (editingProduct) {
      updateMutation.mutate({ id: editingProduct.id, body: payload }, {
        onSuccess: () => setFormOpen(false),
        onError,
      });
    } else {
      createMutation.mutate(payload, {
        onSuccess: () => setFormOpen(false),
        onError,
      });
    }
  });

  const saving = createMutation.isPending || updateMutation.isPending;
  const rows = data?.data ?? [];
  // ADR-12: `sale_price` is omitted for OMBORCHI; hide the whole column then.
  const showPrice = rows.length === 0 || rows.some((p) => p.sale_price !== undefined);
  const meta = data?.meta;
  const errors = form.formState.errors;

  usePageClamp(page, meta, setPage);

  return (
    <>
      <Breadcrumb items={[{ label: 'Bosh sahifa', to: '/' }, { label: 'Mahsulotlar' }]} />
      <PageHeader
        title="Mahsulotlar"
        subtitle={`Jami ${meta?.total ?? 0} ta mahsulot · ${lowStockCount ?? 0} tasi kritik qoldiqda`}
        actions={
          <>
            <Button
              variant="secondary"
              icon={<Download size={16} />}
              onClick={() => downloadCsv(csvFileName('mahsulotlar'), rows, buildProductCsv(canExportPurchasePrice))}
            >
              Eksport
            </Button>
            {canCreate ? (
              <Button variant="primary" icon={<Plus size={16} />} onClick={openCreate}>Yangi mahsulot</Button>
            ) : null}
          </>
        }
      />

      <TableWrap>
        <TableToolbar
          filters={
            <>
              <Select value={categoryId} onChange={(e) => onFilterChange('categoryId')(e.target.value)} style={{ width: 180 }}>
                <option value="">Barcha kategoriyalar</option>
                {categories?.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </Select>
              <Select value={stockLevel} onChange={(e) => onFilterChange('stockLevel')(e.target.value)} style={{ width: 160 }}>
                <option value="">Barchasi</option>
                <option value="KRITIK">{STOCK_LEVEL_LABEL.KRITIK}</option>
                <option value="KAM">{STOCK_LEVEL_LABEL.KAM}</option>
                <option value="YETARLI">{STOCK_LEVEL_LABEL.YETARLI}</option>
              </Select>
              <Select value={isActive} onChange={(e) => onFilterChange('isActive')(e.target.value)} style={{ width: 140 }}>
                <option value="">Barchasi</option>
                <option value="true">Faol</option>
                <option value="false">Nofaol</option>
              </Select>
              <span className="t-small muted" style={{ whiteSpace: 'nowrap' }}>
                {meta?.total ?? 0} ta natija
              </span>
            </>
          }
        >
          <div className="relative" style={{ width: 280 }}>
            <Search
              size={16}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
              style={{ color: 'var(--neutral-400)' }}
            />
            <Input
              value={search}
              onChange={(e) => onFilterChange('search')(e.target.value)}
              placeholder="Mahsulot nomi yoki SKU bo'yicha qidirish"
              className="input--icon-left"
              aria-label="Mahsulot nomi yoki SKU bo'yicha qidirish"
            />
          </div>
        </TableToolbar>

        {isError ? (
          <ErrorBlock message={apiErrorMessage(error)} onRetry={() => refetch()} />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <th style={{ width: 40 }}>
                    <input type="checkbox" className="checkbox" aria-label="Hammasini tanlash" />
                  </th>
                  <th>SKU</th>
                  <th>Mahsulot</th>
                  <th>Kategoriya</th>
                  <th>Birlik</th>
                  {showPrice ? <th className="table__num">Sotuv narxi</th> : null}
                  <th className="table__num">Qoldiq</th>
                  <th>Holat</th>
                  <th style={{ width: 112 }}>{canUpdate || canDelete ? 'Amallar' : "Ko'rish"}</th>
                </tr>
              </thead>
              {isLoading ? (
                <TableSkeleton rows={10} cols={showPrice ? 9 : 8} />
              ) : (
                <tbody>
                  {rows.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <input type="checkbox" className="checkbox" aria-label={`${p.name} ni tanlash`} />
                      </td>
                      <td>
                        <span className="row items-center gap-1">
                          {p.sku}
                          {/* E1 — MXIK to'ldirilmagan mahsulotlar uchun vizual belgi
                              (soliq hisoboti uchun muhim — qaysi tovarlar hali
                              kodlanmagani shu yerda darhol ko'rinadi). */}
                          {canUpdate && !p.mxik_code ? (
                            <span title="MXIK kodi kiritilmagan — soliq hisoboti uchun to'ldirish kerak">
                              <AlertTriangle
                                size={13}
                                style={{ color: 'var(--warning-500)' }}
                                aria-label="MXIK kodi kiritilmagan"
                              />
                            </span>
                          ) : null}
                        </span>
                      </td>
                      <td>
                        <CellMain
                          title={<Link to={`/products/${p.id}`}>{p.name}</Link>}
                          subtitle={p.supplier?.name}
                          media={
                            <span
                              className="row items-center justify-center"
                              style={{
                                width: 36, height: 36, borderRadius: 'var(--r-md)',
                                background: 'var(--neutral-100)', color: 'var(--neutral-400)', flexShrink: 0,
                              }}
                            >
                              <Package size={18} />
                            </span>
                          }
                        />
                      </td>
                      <td>{p.category?.name ?? '—'}</td>
                      <td>{p.unit?.short_name ?? '—'}</td>
                      {p.sale_price !== undefined ? (
                        <td className="table__num"><Num>{formatMoney(p.sale_price)}</Num></td>
                      ) : null}
                      <td className="table__num">
                        <span className="row items-center gap-1" style={{ justifyContent: 'flex-end' }}>
                          <Num value={p.total_stock} suffix={p.unit?.short_name} tone={p.stock_level === 'KRITIK' ? 'danger' : undefined} />
                          {p.stock_level === 'KRITIK' ? <AlertTriangle size={14} style={{ color: 'var(--danger-500)' }} /> : null}
                        </span>
                      </td>
                      <td>
                        {p.is_active ? (
                          <StockLevelBadge value={p.stock_level ?? 'YETARLI'} />
                        ) : (
                          <span className="badge" style={{ background: 'var(--neutral-100)', color: 'var(--neutral-500)' }}>
                            Nofaol
                          </span>
                        )}
                      </td>
                      <td>
                        <RowActions>
                          <button type="button" className="icon-btn" aria-label="Ko'rish" onClick={() => navigate(`/products/${p.id}`)}>
                            <Eye size={16} />
                          </button>
                          {/* SEC-05 — edit / delete */}
                          {canUpdate ? (
                            <button type="button" className="icon-btn" aria-label="Tahrirlash" onClick={() => openEdit(p)}>
                              <Pencil size={16} />
                            </button>
                          ) : null}
                          {canDelete ? (
                            <button type="button" className="icon-btn" aria-label="O'chirish" onClick={() => setDeleteTarget(p)}>
                              <Trash2 size={16} />
                            </button>
                          ) : null}
                        </RowActions>
                      </td>
                    </tr>
                  ))}
                </tbody>
              )}
            </Table>

            {!isLoading && rows.length === 0 ? (
              <EmptyState
                title="Mahsulot topilmadi"
                description="Filtr shartlarini o'zgartirib ko'ring yoki yangi mahsulot qo'shing."
                action={canCreate ? (
                  <Button variant="primary" icon={<Plus size={16} />} onClick={openCreate}>Yangi mahsulot</Button>
                ) : undefined}
              />
            ) : null}

            {meta ? (
              <Pagination
                page={page}
                totalPages={meta.totalPages}
                total={meta.total}
                limit={PAGE_SIZE}
                onChange={setPage}
                itemLabel="ta"
              />
            ) : null}
          </>
        )}
      </TableWrap>

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        size="lg"
        title={editingProduct ? 'Mahsulotni tahrirlash' : "Yangi mahsulot qo'shish"}
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)}>Bekor qilish</Button>
            <Button variant="primary" loading={saving} onClick={onSubmit}>Saqlash</Button>
          </>
        }
      >
        <form className="grid grid-cols-2 gap-4" onSubmit={onSubmit}>
          <Field label="Mahsulot nomi" error={errors.name?.message} className="col-span-2">
            <Input
              {...form.register('name')}
              placeholder="Masalan: Sement M400 50kg qop"
              invalid={Boolean(errors.name)}
            />
          </Field>

          <Field label="SKU" error={errors.sku?.message}>
            <Input
              {...form.register('sku')}
              placeholder="Masalan: SM-M400-50"
              invalid={Boolean(errors.sku)}
            />
          </Field>
          <Field label="Kategoriya" error={errors.category_id?.message}>
            <Select {...form.register('category_id', { valueAsNumber: true })} invalid={Boolean(errors.category_id)}>
              <option value={0}>Tanlang...</option>
              {categoryOptions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>

          <Field label="O'lchov birligi" error={errors.unit_id?.message}>
            <Select {...form.register('unit_id', { valueAsNumber: true })} invalid={Boolean(errors.unit_id)}>
              <option value={0}>Tanlang...</option>
              {units?.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </Select>
          </Field>
          <Field label="Yetkazib beruvchi" optional>
            <Select {...form.register('supplier_id', { valueAsNumber: true })}>
              <option value={0}>Belgilanmagan</option>
              {supplierOptions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </Field>

          {purchasePriceHidden ? null : (
            <Field label="Kelish narxi" error={errors.purchase_price?.message}>
              <Input
                type="number"
                step="0.01"
                suffix="so'm"
                {...form.register('purchase_price', { valueAsNumber: true })}
                invalid={Boolean(errors.purchase_price)}
              />
            </Field>
          )}
          <Field label="Sotuv narxi" error={errors.sale_price?.message}>
            <Input
              type="number"
              step="0.01"
              suffix="so'm"
              {...form.register('sale_price', { valueAsNumber: true })}
              invalid={Boolean(errors.sale_price)}
            />
          </Field>

          <Field label="Minimal qoldiq" error={errors.min_stock?.message}>
            <Input
              type="number"
              step="0.001"
              {...form.register('min_stock', { valueAsNumber: true })}
              invalid={Boolean(errors.min_stock)}
            />
          </Field>
          <div />

          {/* POS-04 (ACCEPTANCE.md, E-bo'lim) — O'zbekiston soliq talablari:
              MXIK/IKPU kodi va QQS. Ikkisi ham majburiy emas — kiritilmasa
              standart qiymatlar (vat_percent=standart, mxik_code="to'ldirilmagan")
              bilan saqlanadi. */}
          <Field
            label="MXIK/IKPU kodi"
            error={errors.mxik_code?.message}
            optional
            hint={!mxikCode ? "To'ldirilmagan — fiskal chek uchun keyinroq kiritiladi" : undefined}
          >
            <Input
              {...form.register('mxik_code')}
              placeholder="17 raqam, masalan 06601001001000000"
              maxLength={17}
              invalid={Boolean(errors.mxik_code)}
            />
          </Field>
          <Field label="O'ram kodi" error={errors.package_code?.message} optional>
            <Input
              {...form.register('package_code')}
              placeholder="Ixtiyoriy"
              maxLength={10}
              invalid={Boolean(errors.package_code)}
            />
          </Field>

          {/* POS-01 (ACCEPTANCE.md, E-bo'lim) — shtrix-kod majburiy emas. */}
          <Field label="Shtrix-kod" error={errors.barcode?.message} optional>
            <Input
              {...form.register('barcode')}
              placeholder="Skanerdan o'qiladigan kod (EAN-8/13, UPC)"
              maxLength={64}
              invalid={Boolean(errors.barcode)}
            />
          </Field>
          <div />

          <Field label="QQS stavkasi" error={errors.vat_percent?.message}>
            <Input
              type="number"
              step="0.01"
              suffix="%"
              {...form.register('vat_percent', { valueAsNumber: true })}
              invalid={Boolean(errors.vat_percent)}
            />
          </Field>
          <Field label="Narx QQS bilan ko'rsatilgan" optional>
            <Checkbox label="Ha (ichidan, standart)" {...form.register('price_includes_vat')} />
          </Field>

          <Field label="Izoh" optional className="col-span-2">
            <Textarea
              {...form.register('description')}
              placeholder="Mahsulot haqida qo'shimcha izoh..."
            />
          </Field>

          <div className="col-span-2">
            <Checkbox label="Faol mahsulot" {...form.register('is_active')} />
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (!deleteTarget) return;
          deleteMutation.mutate(deleteTarget.id, { onSuccess: () => setDeleteTarget(null) });
        }}
        title="Mahsulotni o'chirish"
        description={<><b>{deleteTarget?.name}</b> o'chirilsinmi? Bu amalni qaytarib bo'lmaydi.</>}
        loading={deleteMutation.isPending}
      />
    </>
  );
}
