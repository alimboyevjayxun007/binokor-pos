import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import axios from 'axios';
import { AlertTriangle, Download, Package, Pencil, Trash2 } from 'lucide-react';
import { Line, LineChart, ResponsiveContainer } from 'recharts';
import {
  Breadcrumb, Button, Card, CardBody, CardHeader, ConfirmModal, EmptyState,
  ErrorBlock, LoadingBlock, MovementTypeBadge, Num, PageHeader, StockLevelBadge, Table, TableWrap,
} from '@/shared/ui';
import { apiErrorMessage } from '@/shared/lib/api';
import { formatDate, formatMoney, formatQuantity } from '@/shared/lib/format';
import { useNow } from '@/shared/hooks';
import { can, isManager, useAuth } from '@/features/auth/auth.store';
import {
  computeStockLevel, useDeleteProduct, useProduct, useProductMovements, useProductStockRow,
} from './products.api';

export default function ProductDetailPage() {
  const now = useNow();
  const routeParams = useParams<{ id: string }>();
  const navigate = useNavigate();
  // SEC-05 — permissions are always read from `useAuth()` at render time.
  const user = useAuth((s) => s.user);
  const canUpdate = can(user, 'products.update');
  const canDelete = can(user, 'products.delete');
  const canReceive = can(user, 'stock_movements.create');
  const canViewStock = can(user, 'stock.read');
  const canViewMovements = can(user, 'stock_movements.read');
  // Field-level block (purchase price, profit, margin): stays role based.
  const canSeePrices = isManager(user);
  const productId = Number(routeParams.id);
  const validId = Number.isFinite(productId) && productId > 0;

  const { data: product, isLoading, isError, error } = useProduct(productId);
  const stockRowQuery = useProductStockRow(product?.sku ?? '', canViewStock);
  const recentMovements = useProductMovements(productId, { limit: 6 }, canViewMovements);
  const sparklineMovements = useProductMovements(productId, { limit: 12 }, canViewMovements);
  const outMovements = useProductMovements(productId, { type: 'CHIQIM', limit: 200 }, canViewMovements);

  const deleteMutation = useDeleteProduct();
  const [deleteOpen, setDeleteOpen] = useState(false);

  const stats30d = useMemo(() => {
    const rows = outMovements.data?.data ?? [];
    const since = now.getTime() - 30 * 24 * 60 * 60 * 1000;
    const recent = rows.filter((m) => new Date(m.created_at).getTime() >= since);
    const quantity = recent.reduce((sum, m) => sum + m.quantity, 0);
    // `sale_price` is omitted for OMBORCHI (ADR-12): no revenue then.
    const revenue = product?.sale_price !== undefined ? quantity * product.sale_price : undefined;
    const count = recent.length;
    const avgBatch = count > 0 ? quantity / count : 0;
    return { quantity, revenue, count, avgBatch };
  }, [outMovements.data, product, now]);

  const sparkData = useMemo(() => {
    const rows = sparklineMovements.data?.data ?? [];
    return [...rows].slice(0, 12).reverse().map((m, i) => ({ i, quantity: m.quantity }));
  }, [sparklineMovements.data]);

  if (!validId) {
    return (
      <EmptyState
        title="Mahsulot topilmadi"
        description="Bu mahsulot mavjud emas yoki o'chirilgan."
        action={
          <Link to="/products" className="btn btn--secondary btn--md"><span>Ro'yxatga qaytish</span></Link>
        }
      />
    );
  }

  if (isLoading) return <LoadingBlock label="Mahsulot yuklanmoqda..." />;

  if (isError || !product) {
    const notFound = axios.isAxiosError(error) && error.response?.status === 404;
    if (notFound) {
      return (
        <EmptyState
          title="Mahsulot topilmadi"
          description="Bu mahsulot mavjud emas yoki o'chirilgan."
          action={
            <Link to="/products" className="btn btn--secondary btn--md"><span>Ro'yxatga qaytish</span></Link>
          }
        />
      );
    }
    return <ErrorBlock message={apiErrorMessage(error)} />;
  }

  const stockRow = canViewStock ? stockRowQuery.data : undefined;
  // SEC-02 — OMBORCHI/SOTUVCHI uchun backend `purchase_price`ni butunlay
  // olib tashlaydi (undefined), shu sababli "Narxlar" blokini ko'rsatishdan
  // oldin aniq tekshiramiz — `NaN` chiqib ketmasligi uchun.
  const hasPurchasePrice = canSeePrices && product.purchase_price != null;
  const salePrice = product.sale_price;
  const profit = hasPurchasePrice && salePrice !== undefined ? salePrice - product.purchase_price : 0;
  const margin = hasPurchasePrice && salePrice !== undefined && salePrice > 0 ? (profit / salePrice) * 100 : 0;

  const criticalWarehouse = stockRow?.per_warehouse.find(
    (w) => computeStockLevel(w.quantity, product.min_stock) === 'KRITIK',
  );

  return (
    <>
      <Breadcrumb
        items={[
          { label: 'Bosh sahifa', to: '/' },
          { label: 'Mahsulotlar', to: '/products' },
          { label: product.name },
        ]}
      />
      <PageHeader
        title={product.name}
        subtitle={`SKU: ${product.sku} · ${product.category?.name ?? '—'} · ${product.supplier?.name ?? "Yetkazib beruvchisiz"}`}
        actions={
          <>
            {/* SEC-05 — edit / delete */}
            {canUpdate ? (
              <Button variant="secondary" icon={<Pencil size={16} />} onClick={() => navigate('/products')}>
                Tahrirlash
              </Button>
            ) : null}
            {canReceive ? (
              <Button variant="secondary" icon={<Download size={16} />} onClick={() => navigate('/warehouse/movements')}>
                Kirim qilish
              </Button>
            ) : null}
            {canDelete ? (
              <Button variant="danger" icon={<Trash2 size={16} />} onClick={() => setDeleteOpen(true)}>
                O'chirish
              </Button>
            ) : null}
          </>
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_352px] gap-5">
        <div className="col gap-5">

          <Card>
            <CardHeader title="Umumiy ma'lumot" />
            <CardBody>
              <div className="row gap-4" style={{ alignItems: 'flex-start' }}>
                <span
                  className="row items-center justify-center"
                  style={{
                    width: 140, height: 140, borderRadius: 'var(--r-lg)',
                    background: 'var(--neutral-100)', color: 'var(--neutral-400)', flexShrink: 0,
                  }}
                >
                  <Package size={40} />
                </span>
                <div className="col gap-2" style={{ flex: 1 }}>
                  <div className="row flex-between">
                    <span className="t-small muted">SKU</span>
                    <span className="t-small strong">{product.sku}</span>
                  </div>
                  <div className="row flex-between">
                    <span className="t-small muted">Kategoriya</span>
                    <span className="t-small strong">{product.category?.name ?? '—'}</span>
                  </div>
                  <div className="row flex-between">
                    <span className="t-small muted">O'lchov birligi</span>
                    <span className="t-small strong">{product.unit?.name ?? '—'}</span>
                  </div>
                  <div className="row flex-between">
                    <span className="t-small muted">Yetkazib beruvchi</span>
                    <span className="t-small strong">{product.supplier?.name ?? '—'}</span>
                  </div>
                  <div className="row flex-between">
                    <span className="t-small muted">Holat</span>
                    {product.is_active ? (
                      <span className="badge badge--yetkazilgan">Faol</span>
                    ) : (
                      <span className="badge" style={{ background: 'var(--neutral-100)', color: 'var(--neutral-500)' }}>
                        Nofaol
                      </span>
                    )}
                  </div>
                  <div className="row flex-between">
                    <span className="t-small muted">Qo'shilgan</span>
                    <span className="t-small strong">{formatDate(product.created_at)}</span>
                  </div>
                  {/* E1 — POS-04 (ACCEPTANCE.md, E-bo'lim): MXIK/IKPU va QQS
                      hozirgacha faqat forma modalida ko'rinardi — soliq
                      hisoboti uchun mahsulot tafsilotida ham ko'rsatiladi. */}
                  <div className="row flex-between">
                    <span className="t-small muted">MXIK/IKPU kodi</span>
                    {product.mxik_code ? (
                      <span className="t-small strong">{product.mxik_code}</span>
                    ) : (
                      <span className="badge" style={{ background: 'var(--warning-50)', color: 'var(--warning-600)' }}>
                        To'ldirilmagan
                      </span>
                    )}
                  </div>
                  <div className="row flex-between">
                    <span className="t-small muted">QQS stavkasi</span>
                    <span className="t-small strong">
                      {(product.vat_percent ?? 12)}%{product.price_includes_vat === false ? " (ustidan)" : " (ichidan)"}
                    </span>
                  </div>
                </div>
              </div>
              <p className="t-small muted">{product.description ?? 'Izoh kiritilmagan'}</p>
            </CardBody>
          </Card>

          {canViewStock ? (
            <Card>
              <CardHeader title="Omborlar bo'yicha qoldiq" />
              <CardBody>
                {/* UX-2-FIX (🟡 item 4) — `TableWrap` prevents page-level
                    horizontal scrolling (same pattern as
                    `OrderDetailPage.tsx`). */}
                <TableWrap>
                <Table>
                  <thead>
                    <tr>
                      <th>Ombor</th>
                      <th className="table__num">Qoldiq</th>
                      <th className="table__num">Minimal</th>
                      <th>Holat</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stockRow?.per_warehouse.map((w) => {
                      const level = computeStockLevel(w.quantity, product.min_stock);
                      return (
                        <tr key={w.warehouse_id}>
                          <td>{w.warehouse_name}</td>
                          <td className="table__num">
                            <Num value={w.quantity} suffix={product.unit?.short_name} tone={level === 'KRITIK' ? 'danger' : undefined} />
                          </td>
                          <td className="table__num">
                            <Num value={product.min_stock} suffix={product.unit?.short_name} />
                          </td>
                          <td><StockLevelBadge value={level} /></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </Table>
                </TableWrap>
                <div className="row flex-between" style={{ borderTop: '1px solid var(--border)', paddingTop: 'var(--sp-3)' }}>
                  <span className="t-small strong">Jami</span>
                  <span className="t-small strong"><Num value={stockRow?.total} suffix={product.unit?.short_name} /></span>
                </div>
              </CardBody>
            </Card>
          ) : null}

          {canViewMovements ? (
            <Card>
              <CardHeader title="Oxirgi harakatlar" />
              <CardBody>
                <TableWrap>
                <Table>
                  <thead>
                    <tr>
                      <th>Sana</th>
                      <th>Turi</th>
                      <th className="table__num">Miqdor</th>
                      <th>Ombor</th>
                      <th>Xodim</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentMovements.data?.data.map((m) => (
                      <tr key={m.id}>
                        <td>{formatDate(m.created_at)}</td>
                        <td><MovementTypeBadge value={m.type} /></td>
                        <td className="table__num">
                          <Num tone={m.type === 'CHIQIM' ? 'danger' : m.type === 'KIRIM' ? 'success' : undefined}>
                            {m.type === 'CHIQIM' ? '−' : m.type === 'KIRIM' ? '+' : ''}
                            {formatQuantity(m.quantity, product.unit?.short_name)}
                          </Num>
                        </td>
                        <td>{m.warehouse?.name ?? '—'}</td>
                        <td>{m.user?.full_name ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
                </TableWrap>
              </CardBody>
            </Card>
          ) : null}

        </div>

        <div className="col gap-5">

          {/* SEC-05/SEC-02 — "Narxlar" bloki (tannarx/foyda/marja) faqat ADMIN/MENEJER */}
          {canSeePrices ? (
            <Card>
              <CardHeader title="Narxlar" />
              <CardBody>
                <div className="row flex-between">
                  <span className="t-small muted">Kelish narxi</span>
                  <span className="t-small strong">
                    {hasPurchasePrice ? formatMoney(product.purchase_price) : '—'}
                  </span>
                </div>
                {salePrice !== undefined ? (
                  <div className="row flex-between">
                    <span className="t-small muted">Sotuv narxi</span>
                    <span className="strong" style={{ fontSize: 'var(--fs-h2)', fontWeight: 700 }}>
                      {formatMoney(salePrice)}
                    </span>
                  </div>
                ) : null}
                <div className="row flex-between">
                  <span className="t-small muted">Foyda</span>
                  <span className="t-small strong">{hasPurchasePrice ? formatMoney(profit) : '—'}</span>
                </div>
                <div className="row flex-between">
                  <span className="t-small muted">Marja</span>
                  <span className="t-small strong" style={{ color: 'var(--success-500)' }}>
                    {hasPurchasePrice ? `${margin.toFixed(1)}%` : '—'}
                  </span>
                </div>
              </CardBody>
            </Card>
          ) : null}

          {canViewMovements ? (
            <Card>
              <CardHeader title="Statistika (30 kun)" />
              <CardBody>
                <div className="row flex-between">
                  <span className="t-small muted">Sotilgan</span>
                  <span className="t-small strong">{formatQuantity(stats30d.quantity, product.unit?.short_name)}</span>
                </div>
                {stats30d.revenue !== undefined ? (
                  <div className="row flex-between">
                    <span className="t-small muted">Tushum</span>
                    <span className="t-small strong">{formatMoney(stats30d.revenue)}</span>
                  </div>
                ) : null}
                <div className="row flex-between">
                  <span className="t-small muted">Sotuvlar soni</span>
                  <span className="t-small strong">{stats30d.count} ta</span>
                </div>
                <div className="row flex-between">
                  <span className="t-small muted">O'rtacha partiya</span>
                  <span className="t-small strong">{formatQuantity(stats30d.avgBatch, product.unit?.short_name)}</span>
                </div>
                <ResponsiveContainer width="100%" height={60}>
                  <LineChart data={sparkData}>
                    <Line type="monotone" dataKey="quantity" stroke="var(--brand-500)" strokeWidth={2} dot={false} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </CardBody>
            </Card>
          ) : null}

          {criticalWarehouse ? (
            <div className="card" style={{ background: 'var(--warning-50)', borderLeft: '3px solid var(--warning-500)' }}>
              <div className="row gap-3" style={{ alignItems: 'flex-start' }}>
                <span style={{ color: 'var(--warning-600)', flexShrink: 0 }}><AlertTriangle size={20} /></span>
                <div className="col gap-3" style={{ flex: 1 }}>
                  <p className="t-small">
                    {`${criticalWarehouse.warehouse_name}da qoldiq minimal darajadan past (${criticalWarehouse.quantity} / ${product.min_stock} ${product.unit?.short_name ?? ''}). Yetkazib beruvchiga buyurtma berish tavsiya etiladi.`}
                  </p>
                  {canViewMovements ? (
                    <Button variant="secondary" size="sm" onClick={() => navigate('/warehouse/movements')}>
                      Buyurtma berish
                    </Button>
                  ) : null}
                </div>
              </div>
            </div>
          ) : null}

        </div>
      </div>

      <ConfirmModal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={() => deleteMutation.mutate(productId, { onSuccess: () => navigate('/products') })}
        title="Mahsulotni o'chirish"
        description={<><b>{product.name}</b> o'chirilsinmi? Bu amalni qaytarib bo'lmaydi.</>}
        loading={deleteMutation.isPending}
      />
    </>
  );
}
