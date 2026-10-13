/**
 * Sotuv tafsiloti — maketda yo'q, `05-mahsulot-tafsiloti.html` uslubiga
 * tayangan holda 2 ustunli joylashuv bilan qurilgan (brief 7-bo'lim, 09-dan
 * keyingi sahifa).
 */
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { Printer } from 'lucide-react';
import { apiErrorMessage, getItem, patchItem, postItem } from '@/shared/lib/api';
import { formatDateTime, formatMoney, formatQuantity } from '@/shared/lib/format';
import { qk } from '@/shared/lib/queryKeys';
import { PAYMENT_METHODS, PAYMENT_METHOD_LABEL } from '@/shared/types/domain';
import type { Order, OrderStatus, PaymentMethod } from '@/shared/types/domain';
import {
  Breadcrumb, Button, Card, CardBody, CardHeader, ConfirmModal, EmptyState, ErrorBlock,
  Field, Input, LoadingBlock, Modal, Num, OrderStatusBadge, PageHeader, PaymentStatusBadge,
  Select, Table, Textarea, toast,
} from '@/shared/ui';

const STATUS_OPTIONS: OrderStatus[] = ['YANGI', 'TASDIQLANGAN', 'YETKAZILGAN'];

function DetailRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="row items-center justify-between gap-2">
      <span className="t-small muted">{label}</span>
      {value}
    </div>
  );
}

export default function OrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const orderId = Number(id);
  const qc = useQueryClient();

  const [cancelOpen, setCancelOpen] = useState(false);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('NAQD');
  const [paymentNote, setPaymentNote] = useState('');

  const query = useQuery({
    queryKey: qk.orders.one(orderId),
    queryFn: () => getItem<Order>(`/orders/${orderId}`),
    enabled: Number.isFinite(orderId),
  });

  const changeStatus = useMutation({
    mutationFn: (status: OrderStatus) => patchItem<Order>(`/orders/${orderId}/status`, { status }),
    onSuccess: () => {
      toast.success('Holat yangilandi');
      void qc.invalidateQueries({ queryKey: qk.orders.one(orderId) });
      void qc.invalidateQueries({ queryKey: qk.orders.all() });
      void qc.invalidateQueries({ queryKey: qk.stock.all() });
      void qc.invalidateQueries({ queryKey: qk.products.all() });
      void qc.invalidateQueries({ queryKey: qk.customers.all() });
    },
    onError: (err: unknown) => toast.error(apiErrorMessage(err)),
  });

  const addPayment = useMutation({
    mutationFn: (body: { amount: number; method: PaymentMethod; note?: string }) =>
      postItem<Order>(`/orders/${orderId}/payments`, body),
    onSuccess: () => {
      toast.success("To'lov qo'shildi");
      setPaymentModalOpen(false);
      setPaymentAmount(0);
      setPaymentNote('');
      void qc.invalidateQueries({ queryKey: qk.orders.one(orderId) });
      void qc.invalidateQueries({ queryKey: qk.orders.all() });
      void qc.invalidateQueries({ queryKey: qk.customers.all() });
    },
    onError: (err: unknown) => toast.error(apiErrorMessage(err)),
  });

  if (query.isLoading) {
    return (
      <>
        <Breadcrumb items={[{ label: 'Bosh sahifa', to: '/' }, { label: 'Sotuvlar', to: '/orders' }, { label: '...' }]} />
        <LoadingBlock label="Sotuv yuklanmoqda..." />
      </>
    );
  }

  if (query.isError || !query.data) {
    const status = axios.isAxiosError(query.error) ? query.error.response?.status : undefined;
    return (
      <>
        <Breadcrumb items={[{ label: 'Bosh sahifa', to: '/' }, { label: 'Sotuvlar', to: '/orders' }, { label: '...' }]} />
        {status === 404 ? (
          <EmptyState
            title="Sotuv topilmadi"
            description="Bu sotuv mavjud emas yoki o'chirilgan bo'lishi mumkin."
            action={<Link to="/orders"><Button variant="secondary">Sotuvlarga qaytish</Button></Link>}
          />
        ) : (
          <ErrorBlock message={apiErrorMessage(query.error)} onRetry={() => query.refetch()} />
        )}
      </>
    );
  }

  const order = query.data;
  const remaining = Math.max(0, order.total_amount - order.paid_amount);
  const isCancelled = order.status === 'BEKOR_QILINGAN';

  function handleStatusSelect(value: string) {
    changeStatus.mutate(value as OrderStatus);
  }

  function handleConfirmCancel() {
    changeStatus.mutate('BEKOR_QILINGAN', { onSuccess: () => setCancelOpen(false) });
  }

  function openPaymentModal() {
    setPaymentAmount(remaining);
    setPaymentModalOpen(true);
  }

  function handleAddPayment() {
    if (paymentAmount <= 0) {
      toast.error("To'lov summasi noldan katta bo'lishi kerak");
      return;
    }
    if (paymentAmount > remaining) {
      toast.error(`To'lov qolgan summadan ko'p bo'lishi mumkin emas: ${formatMoney(remaining)}`);
      return;
    }
    addPayment.mutate({ amount: paymentAmount, method: paymentMethod, note: paymentNote.trim() || undefined });
  }

  return (
    <>
      <Breadcrumb
        items={[{ label: 'Bosh sahifa', to: '/' }, { label: 'Sotuvlar', to: '/orders' }, { label: order.order_number }]}
      />

      <PageHeader
        title={order.order_number}
        subtitle={`${formatDateTime(order.created_at)} · ${order.customer?.full_name ?? '—'} · ${order.warehouse?.name ?? '—'}`}
        actions={
          <>
            <Button variant="secondary" icon={<Printer size={16} />} onClick={() => window.print()}>
              Chop etish
            </Button>
            {!isCancelled ? (
              <Select
                value={order.status}
                onChange={(e) => handleStatusSelect(e.target.value)}
                disabled={changeStatus.isPending}
                style={{ width: 180 }}
                aria-label="Sotuv holati"
              >
                {STATUS_OPTIONS.map((s) => (
                  <option key={s} value={s}>{s === 'YANGI' ? 'Yangi' : s === 'TASDIQLANGAN' ? 'Tasdiqlangan' : 'Yetkazilgan'}</option>
                ))}
              </Select>
            ) : null}
            <Button variant="danger" disabled={isCancelled} onClick={() => setCancelOpen(true)}>
              Bekor qilish
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_352px] gap-5">
        {/* ===== CHAP ===== */}
        <div className="col gap-5">
          <Card>
            <CardHeader title="Sotuv tarkibi" />
            <CardBody className="flex flex-col gap-4">
              <Table>
                <thead>
                  <tr>
                    <th>№</th>
                    <th>Mahsulot</th>
                    <th className="table__num">Miqdor</th>
                    <th className="table__num">Narx</th>
                    <th className="table__num">Summa</th>
                  </tr>
                </thead>
                <tbody>
                  {(order.items ?? []).map((item, i) => (
                    <tr key={item.id}>
                      <td>{i + 1}</td>
                      <td>
                        <span className="t-body-strong">{item.product?.name ?? '—'}</span>
                        {item.product?.sku ? <span className="t-caption muted"> · {item.product.sku}</span> : null}
                      </td>
                      <td className="table__num">{formatQuantity(item.quantity, item.product?.unit?.short_name)}</td>
                      <td className="table__num"><Num>{formatMoney(item.unit_price)}</Num></td>
                      <td className="table__num"><Num>{formatMoney(item.total_price)}</Num></td>
                    </tr>
                  ))}
                </tbody>
              </Table>

              <div className="col gap-2" style={{ alignSelf: 'flex-end', width: 260 }}>
                <DetailRow label="Oraliq summa" value={<Num>{formatMoney(order.subtotal)}</Num>} />
                <DetailRow label="Chegirma" value={<Num tone={order.discount > 0 ? 'danger' : undefined}>{formatMoney(order.discount)}</Num>} />
                <div style={{ height: 1, background: 'var(--border)' }} />
                <DetailRow label="Jami" value={<span className="t-h2">{formatMoney(order.total_amount)}</span>} />
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="To'lovlar tarixi" />
            <CardBody>
              {(order.payments ?? []).length === 0 ? (
                <EmptyState title="To'lov qilinmagan" description="Bu sotuv uchun hali to'lov kiritilmagan." />
              ) : (
                <Table>
                  <thead>
                    <tr>
                      <th>Sana</th>
                      <th>Usul</th>
                      <th className="table__num">Summa</th>
                      <th>Xodim</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(order.payments ?? []).map((p) => (
                      <tr key={p.id}>
                        <td>{formatDateTime(p.paid_at)}</td>
                        <td>{PAYMENT_METHOD_LABEL[p.method]}</td>
                        <td className="table__num"><Num>{formatMoney(p.amount)}</Num></td>
                        <td>{p.user?.full_name ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              )}
            </CardBody>
          </Card>
        </div>

        {/* ===== O'NG ===== */}
        <div className="col gap-5">
          <Card>
            <CardHeader title="Holat" />
            <CardBody className="col gap-3">
              <DetailRow label="Sotuv holati" value={<OrderStatusBadge value={order.status} />} />
              <DetailRow label="To'lov holati" value={<PaymentStatusBadge value={order.payment_status} />} />
              <DetailRow label="Sotuvchi" value={<span className="t-body-strong">{order.user?.full_name ?? '—'}</span>} />
              <DetailRow label="Ombor" value={<span className="t-body-strong">{order.warehouse?.name ?? '—'}</span>} />
              <DetailRow label="Yaratilgan" value={<span className="t-small">{formatDateTime(order.created_at)}</span>} />
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="To'lov" />
            <CardBody className="col gap-3">
              <DetailRow label="Jami summa" value={<Num>{formatMoney(order.total_amount)}</Num>} />
              <DetailRow label="To'langan" value={<Num tone="success">{formatMoney(order.paid_amount)}</Num>} />
              <DetailRow label="Qolgan" value={<span className="t-h3" style={{ color: 'var(--danger-500)' }}>{formatMoney(remaining)}</span>} />
              {remaining > 0 ? (
                <Button variant="primary" block onClick={openPaymentModal}>To'lov qo'shish</Button>
              ) : null}
            </CardBody>
          </Card>
        </div>
      </div>

      <ConfirmModal
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        onConfirm={handleConfirmCancel}
        title="Sotuvni bekor qilish"
        description={`${order.order_number} bekor qilinsinmi? Mahsulotlar ombor qoldig'iga qaytariladi.`}
        confirmLabel="Bekor qilish"
        loading={changeStatus.isPending}
      />

      <Modal
        open={paymentModalOpen}
        onClose={() => setPaymentModalOpen(false)}
        title="To'lov qo'shish"
        footer={
          <>
            <Button variant="secondary" onClick={() => setPaymentModalOpen(false)}>Bekor qilish</Button>
            <Button variant="primary" loading={addPayment.isPending} onClick={handleAddPayment}>Saqlash</Button>
          </>
        }
      >
        <div className="col gap-4">
          <Field label="Summa" hint={`Maksimal: ${formatMoney(remaining)}`}>
            <Input
              type="number"
              min={0}
              max={remaining}
              value={paymentAmount}
              onChange={(e) => setPaymentAmount(Math.max(0, Number(e.target.value) || 0))}
              suffix="so'm"
            />
          </Field>
          <Field label="To'lov usuli">
            <Select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}>
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>{PAYMENT_METHOD_LABEL[m]}</option>
              ))}
            </Select>
          </Field>
          <Field label="Izoh" optional>
            <Textarea value={paymentNote} onChange={(e) => setPaymentNote(e.target.value)} rows={3} />
          </Field>
        </div>
      </Modal>
    </>
  );
}
