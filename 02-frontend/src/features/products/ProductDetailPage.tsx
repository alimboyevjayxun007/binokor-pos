import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import axios from 'axios';
import { AlertTriangle, Download, Package, Pencil, Trash2 } from 'lucide-react';
import { Line, LineChart, ResponsiveContainer } from 'recharts';
import {
  Breadcrumb, Button, Card, CardBody, CardHeader, ConfirmModal, EmptyState,
  ErrorBlock, LoadingBlock, MovementTypeBadge, Num, PageHeader, StockLevelBadge, Table,
} from '@/shared/ui';
import { apiErrorMessage } from '@/shared/lib/api';
import { formatDate, formatMoney, formatQuantity } from '@/shared/lib/format';
import { useNow } from '@/shared/hooks';
import {
  computeStockLevel, useDeleteProduct, useProduct, useProductMovements, useProductStockRow,
} from './products.api';

export default function ProductDetailPage() {
  const now = useNow();
  const routeParams = useParams<{ id: string }>();
  const navigate = useNavigate();
  const productId = Number(routeParams.id);
  const validId = Number.isFinite(productId) && productId > 0;

  const { data: product, isLoading, isError, error } = useProduct(productId);
  const stockRowQuery = useProductStockRow(product?.sku ?? '');
  const recentMovements = useProductMovements(productId, { limit: 6 });
  const sparklineMovements = useProductMovements(productId, { limit: 12 });
  const outMovements = useProductMovements(productId, { type: 'CHIQIM', limit: 200 });

  const deleteMutation = useDeleteProduct();
  const [deleteOpen, setDeleteOpen] = useState(false);

  const stats30d = useMemo(() => {
    const rows = outMovements.data?.data ?? [];
    const since = now.getTime() - 30 * 24 * 60 * 60 * 1000;
    const recent = rows.filter((m) => new Date(m.created_at).getTime() >= since);
    const quantity = recent.reduce((sum, m) => sum + m.quantity, 0);
    const revenue = product ? quantity * product.sale_price : 0;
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

  const stockRow = stockRowQuery.data;
  const profit = product.sale_price - product.purchase_price;
  const margin = product.sale_price > 0 ? (profit / product.sale_price) * 100 : 0;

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
            <Button variant="secondary" icon={<Pencil size={16} />} onClick={() => navigate('/products')}>
              Tahrirlash
            </Button>
            <Button variant="secondary" icon={<Download size={16} />} onClick={() => navigate('/warehouse/movements')}>
              Kirim qilish
            </Button>
            <Button variant="danger" icon={<Trash2 size={16} />} onClick={() => setDeleteOpen(true)}>
              O'chirish
            </Button>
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
                </div>
              </div>
              <p className="t-small muted">{product.description ?? 'Izoh kiritilmagan'}</p>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Omborlar bo'yicha qoldiq" />
            <CardBody>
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
              <div className="row flex-between" style={{ borderTop: '1px solid var(--border)', paddingTop: 'var(--sp-3)' }}>
                <span className="t-small strong">Jami</span>
                <span className="t-small strong"><Num value={stockRow?.total} suffix={product.unit?.short_name} /></span>
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Oxirgi harakatlar" />
            <CardBody>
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
            </CardBody>
          </Card>

        </div>

        <div className="col gap-5">

          <Card>
            <CardHeader title="Narxlar" />
            <CardBody>
              <div className="row flex-between">
                <span className="t-small muted">Kelish narxi</span>
                <span className="t-small strong">{formatMoney(product.purchase_price)}</span>
              </div>
              <div className="row flex-between">
                <span className="t-small muted">Sotuv narxi</span>
                <span className="strong" style={{ fontSize: 'var(--fs-h2)', fontWeight: 700 }}>
                  {formatMoney(product.sale_price)}
                </span>
              </div>
              <div className="row flex-between">
                <span className="t-small muted">Foyda</span>
                <span className="t-small strong">{formatMoney(profit)}</span>
              </div>
              <div className="row flex-between">
                <span className="t-small muted">Marja</span>
                <span className="t-small strong" style={{ color: 'var(--success-500)' }}>{margin.toFixed(1)}%</span>
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Statistika (30 kun)" />
            <CardBody>
              <div className="row flex-between">
                <span className="t-small muted">Sotilgan</span>
                <span className="t-small strong">{formatQuantity(stats30d.quantity, product.unit?.short_name)}</span>
              </div>
              <div className="row flex-between">
                <span className="t-small muted">Tushum</span>
                <span className="t-small strong">{formatMoney(stats30d.revenue)}</span>
              </div>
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

          {criticalWarehouse ? (
            <div className="card" style={{ background: 'var(--warning-50)', borderLeft: '3px solid var(--warning-500)' }}>
              <div className="row gap-3" style={{ alignItems: 'flex-start' }}>
                <span style={{ color: 'var(--warning-600)', flexShrink: 0 }}><AlertTriangle size={20} /></span>
                <div className="col gap-3" style={{ flex: 1 }}>
                  <p className="t-small">
                    {`${criticalWarehouse.warehouse_name}da qoldiq minimal darajadan past (${criticalWarehouse.quantity} / ${product.min_stock} ${product.unit?.short_name ?? ''}). Yetkazib beruvchiga buyurtma berish tavsiya etiladi.`}
                  </p>
                  <Button variant="secondary" size="sm" onClick={() => navigate('/warehouse/movements')}>
                    Buyurtma berish
                  </Button>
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
