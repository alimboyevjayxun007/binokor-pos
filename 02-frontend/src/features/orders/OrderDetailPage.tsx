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
import {
  DELIVERY_STATUS_LABEL, FISCAL_STATUS_BADGE, FISCAL_STATUS_LABEL, PAYMENT_METHODS, PAYMENT_METHOD_LABEL, PAYMENT_TYPE_LABEL,
} from '@/shared/types/domain';
import type { DeliveryStatus, Order, OrderStatus, PaymentMethod } from '@/shared/types/domain';
import { can, isManager, useAuth } from '@/features/auth/auth.store';
import {
  Badge, Breadcrumb, Button, Card, CardBody, CardHeader, ConfirmModal, EmptyState, ErrorBlock,
  Field, FiscalStatusBadge, Input, LoadingBlock, Modal, Num, OrderStatusBadge, PageHeader,
  PaymentStatusBadge, Select, Table, TableWrap, Textarea, toast,
} from '@/shared/ui';
import { useNow } from '@/shared/hooks';
// POS-05 (E2) / E1 — fiskal holat ushbu sahifaga ulanadi (`fiscal.api.ts`
// ATAYLAB alohida modulda, `docs/ishlar/HOLAT.md` izolyatsiya qoidasi).
import {
  FISCAL_RECEIPT_TYPE_LABEL, latestRefundReceipt, latestSaleReceipt, useFiscalStatus, useRetryFiscal,
} from '@/features/fiscal/fiscal.api';
// POS-02 — termal chek shabloni (ekranda ko'rinmaydi, faqat chop etishda).
import { ReceiptPrint } from './ReceiptPrint';

const STATUS_OPTIONS: OrderStatus[] = ['YANGI', 'TASDIQLANGAN', 'YETKAZILGAN'];

/** D3 — `GET /orders/delivery-candidates` javobi (PII'siz, faqat tanlash uchun). */
interface DeliveryCandidate {
  id: number;
  full_name: string;
  role: string;
}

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
  const now = useNow();

  // SEC-05 — permissions are always read from `useAuth()` at render time.
  const user = useAuth((s) => s.user);
  const canChangeStatus = can(user, 'orders.update_status');
  const canTakePayment = can(user, 'orders.payments.create');
  const canSeeFiscal = can(user, 'fiscal.status.read');
  const canRetryFiscal = can(user, 'fiscal.retry');
  // D3 — assigning needs the candidate list as well.
  const canAssignDelivery = can(user, 'orders.delivery.assign') && can(user, 'orders.delivery_candidates.read');
  // Field-level block (who changed a price, SYS-02): stays role based.
  const canSeePriceOverride = isManager(user);

  const [cancelOpen, setCancelOpen] = useState(false);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('NAQD');
  const [paymentNote, setPaymentNote] = useState('');
  const [deliveryUserId, setDeliveryUserId] = useState<number | ''>('');

  const query = useQuery({
    queryKey: qk.orders.one(orderId),
    queryFn: () => getItem<Order>(`/orders/${orderId}`),
    enabled: Number.isFinite(orderId),
  });

  // E1 — POS-05: fiscal status and attempt history (the QR/fiscal mark on the
  // receipt template comes from this request). UX-2-FIX (🔵 item 5) — it is not
  // sent at all without the permission.
  const fiscalQuery = useFiscalStatus(orderId, canSeeFiscal);
  const fiscalReceipts = canSeeFiscal ? fiscalQuery.data?.receipts ?? [] : [];
  // The printed receipt carries the sale's fiscal mark, never a refund's.
  const saleReceipt = latestSaleReceipt(fiscalReceipts);
  const refundReceipt = latestRefundReceipt(fiscalReceipts);
  const confirmedRefund = refundReceipt?.status === 'MUVAFFAQIYATLI' ? refundReceipt : undefined;
  const retryFiscal = useRetryFiscal();

  // D3 — only loaded for users who can assign a delivery.
  const candidatesQuery = useQuery({
    queryKey: qk.orders.deliveryCandidates(),
    queryFn: () => getItem<DeliveryCandidate[]>('/orders/delivery-candidates'),
    enabled: canAssignDelivery,
  });
  const candidates = candidatesQuery.data ?? [];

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

  // D3 — buyurtmani yetkazishga tayinlash (ADMIN/MENEJER).
  const assignDelivery = useMutation({
    mutationFn: (deliveryUserIdToAssign: number) =>
      patchItem<Order>(`/orders/${orderId}/delivery`, { delivery_user_id: deliveryUserIdToAssign }),
    onSuccess: () => {
      toast.success('Yetkazuvchi tayinlandi');
      void qc.invalidateQueries({ queryKey: qk.orders.one(orderId) });
      void qc.invalidateQueries({ queryKey: qk.orders.all() });
    },
    onError: (err: unknown) => toast.error(apiErrorMessage(err)),
  });

  // D3 — yetkazuvchining o'zi "Yetkazildi" deb belgilaydi.
  const completeDelivery = useMutation({
    mutationFn: () => patchItem<Order>(`/orders/${orderId}/delivery/complete`),
    onSuccess: () => {
      toast.success('Yetkazish yakunlandi');
      void qc.invalidateQueries({ queryKey: qk.orders.one(orderId) });
      void qc.invalidateQueries({ queryKey: qk.orders.all() });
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
  // ADR-12: the backend omits every money field for OMBORCHI; sections are
  // hidden (not zeroed) when the field is absent.
  const showOrderMoney = order.total_amount !== undefined;
  const showPayments = order.payments !== undefined;
  const showItemMoney = (order.items ?? []).some((item) => item.unit_price !== undefined);
  const remaining = Math.max(0, (order.total_amount ?? 0) - (order.paid_amount ?? 0));
  const isCancelled = order.status === 'BEKOR_QILINGAN';
  // ADR-14 — a cancelled sale with a confirmed SALE receipt whose REFUND is missing or unconfirmed.
  const needsRefundRetry = isCancelled && saleReceipt !== undefined && confirmedRefund === undefined;
  // D3 -- delivery_status eski yozuvlarda/mockda yo'q bo'lishi mumkin
  // (ixtiyoriy maydon) -> yo'q bo'lsa hali tayinlanmagan deb qabul qilinadi.
  const deliveryStatus: DeliveryStatus = order.delivery_status ?? 'TAYINLANMAGAN';
  // Role check kept on purpose: the backend limits everyone but ADMIN/MENEJER
  // to their own delivery, and managers never had this button here.
  const isMyDelivery = !isManager(user) && order.delivery_user_id === user?.id;
  const canCompleteDelivery =
    can(user, 'orders.delivery.complete') && isMyDelivery && deliveryStatus !== 'YETKAZILDI';
  // Backend kontekstli PII istisnosi orqali hal qiladi (pickCustomerDetail)
  // -- bu yerda faqat javobda borligiga qarab ko'rsatamiz, qo'shimcha rol
  // tekshiruvi yo'q (aks holda ikki joyda bir xil qoida takrorlanib qolardi).
  const hasDeliveryContact = Boolean(order.customer?.phone || order.customer?.address);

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

  function handleAssignDelivery() {
    if (deliveryUserId === '') {
      toast.error('Yetkazuvchi tanlanmagan');
      return;
    }
    assignDelivery.mutate(deliveryUserId);
  }

  function handleCompleteDelivery() {
    completeDelivery.mutate();
  }

  /**
   * POS-02 — kenglik `document.body`ga SINXRON yoziladi (React holat/qayta
   * render kutilmaydi), so'ng darhol `window.print()` chaqiriladi — aks
   * holda `@media print` qoidasi eski kenglik bilan ishga tushib qolishi
   * mumkin edi.
   */
  function handlePrint(width: '58mm' | '80mm') {
    document.body.setAttribute('data-receipt-width', width);
    window.print();
  }

  function handleRetryFiscal() {
    retryFiscal.mutate(orderId);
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
            {/* SEC-05 — print (`orders.payments.create`, PRM D.2).
                POS-02 — separate buttons for the 80mm (default) and 58mm
                (optional) thermal receipt: same template (`ReceiptPrint.tsx`),
                only the printed width differs. */}
            {canTakePayment ? (
              <>
                <Button variant="secondary" icon={<Printer size={16} />} onClick={() => handlePrint('80mm')}>
                  Chek (80mm)
                </Button>
                <Button variant="ghost" size="sm" onClick={() => handlePrint('58mm')}>
                  58mm
                </Button>
              </>
            ) : null}
            {/* SEC-05 — change status / cancel */}
            {canChangeStatus ? (
              <>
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
            ) : null}
          </>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_352px] gap-5">
        {/* ===== CHAP ===== */}
        <div className="col gap-5">
          <Card>
            <CardHeader title="Sotuv tarkibi" />
            <CardBody className="flex flex-col gap-4">
              {/*
                UX-2-FIX (🟡 4-band) — `TableWrap` (`StockPage.tsx`/
                `ProductsPage.tsx`dagi mavjud naqsh, `styles/shell.css`
                `.table-wrap`) 768px va undan kichik ekranda jadvalni
                O'Z ICHIDA gorizontal aylantiradi (`.table { min-width:
                760px }` shu konteyner ICHIDA, SAHIFA darajasida EMAS).
                Wrapper'siz 760px jadval 679px konteynerdan 81px chiqib,
                `main` darajasida gorizontal skroll yaratardi (o'lchangan).
              */}
              <TableWrap>
              <Table>
                <thead>
                  <tr>
                    <th>№</th>
                    <th>Mahsulot</th>
                    <th className="table__num">Miqdor</th>
                    {showItemMoney ? <th className="table__num">Narx</th> : null}
                    {showItemMoney ? <th className="table__num">Summa</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {(order.items ?? []).map((item, i) => {
                    // DE-FIX item 3 (domain acceptance audit of sections D/E,
                    // RET-02/SYS-02) — when the cashier changed `unit_price` by
                    // hand (differs from `list_price`), the standard price is
                    // shown struck through. Managers only
                    // (`canSeePriceOverride`): others see the plain price, who
                    // gave a discount is not their concern.
                    const isOverridden =
                      canSeePriceOverride && item.list_price !== undefined && item.list_price !== item.unit_price;
                    return (
                      <tr key={item.id}>
                        <td>{i + 1}</td>
                        <td>
                          <span className="t-body-strong">{item.product?.name ?? '—'}</span>
                          {item.product?.sku ? <span className="t-caption muted"> · {item.product.sku}</span> : null}
                        </td>
                        <td className="table__num">{formatQuantity(item.quantity, item.unit?.short_name ?? item.product?.unit?.short_name)}</td>
                        {item.unit_price !== undefined ? (
                        <td className="table__num">
                          {isOverridden ? (
                            <div className="col items-end">
                              <span className="t-caption muted" style={{ textDecoration: 'line-through' }}>
                                {formatMoney(item.list_price!)}
                              </span>
                              <Num>{formatMoney(item.unit_price)}</Num>
                              <Badge className="badge--bekor">chegirma</Badge>
                            </div>
                          ) : (
                            <Num>{formatMoney(item.unit_price)}</Num>
                          )}
                        </td>
                        ) : null}
                        {item.total_price !== undefined ? (
                          <td className="table__num"><Num>{formatMoney(item.total_price)}</Num></td>
                        ) : null}
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
              </TableWrap>

              {showOrderMoney ? (
                <div className="col gap-2" style={{ alignSelf: 'flex-end', width: 260 }}>
                  <DetailRow label="Oraliq summa" value={<Num>{formatMoney(order.subtotal ?? 0)}</Num>} />
                  <DetailRow label="Chegirma" value={<Num tone={(order.discount ?? 0) > 0 ? 'danger' : undefined}>{formatMoney(order.discount ?? 0)}</Num>} />
                  <div style={{ height: 1, background: 'var(--border)' }} />
                  <DetailRow label="Jami" value={<span className="t-h2">{formatMoney(order.total_amount ?? 0)}</span>} />
                </div>
              ) : null}
            </CardBody>
          </Card>

          {showPayments ? (
          <Card>
            <CardHeader title="To'lovlar tarixi" />
            <CardBody>
              {(order.payments ?? []).length === 0 ? (
                <EmptyState title="To'lov qilinmagan" description="Bu sotuv uchun hali to'lov kiritilmagan." />
              ) : (
                <TableWrap>
                <Table>
                  <thead>
                    <tr>
                      <th>Sana</th>
                      <th>Turi</th>
                      <th>Usul</th>
                      <th className="table__num">Summa</th>
                      <th>Xodim</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(order.payments ?? []).map((p) => (
                      <tr key={p.id}>
                        <td>{formatDateTime(p.paid_at)}</td>
                        <td>
                          {/* RET-08 — bekor qilingan sotuvdan qaytarilgan pul alohida ko'rinadi */}
                          <Badge className={p.type === 'QAYTARISH' ? 'badge--bekor' : 'badge--yetkazilgan'}>
                            {PAYMENT_TYPE_LABEL[p.type ?? 'TOLOV']}
                          </Badge>
                        </td>
                        <td>{PAYMENT_METHOD_LABEL[p.method]}</td>
                        <td className="table__num"><Num>{formatMoney(p.amount)}</Num></td>
                        <td>{p.user?.full_name ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
                </TableWrap>
              )}
            </CardBody>
          </Card>
          ) : null}
        </div>

        {/* ===== O'NG ===== */}
        <div className="col gap-5">
          <Card>
            <CardHeader title="Holat" />
            <CardBody className="col gap-3">
              <DetailRow label="Sotuv holati" value={<OrderStatusBadge value={order.status} />} />
              {order.payment_status !== undefined ? (
                <DetailRow label="To'lov holati" value={<PaymentStatusBadge value={order.payment_status} />} />
              ) : null}
              <DetailRow label="Sotuvchi" value={<span className="t-body-strong">{order.user?.full_name ?? '—'}</span>} />
              <DetailRow label="Ombor" value={<span className="t-body-strong">{order.warehouse?.name ?? '—'}</span>} />
              {/* ADR-13 — the register of the seller's shift the sale was made on. */}
              {order.cash_register ? (
                <DetailRow label="Kassa" value={<span className="t-body-strong">{order.cash_register.name}</span>} />
              ) : null}
              <DetailRow label="Yaratilgan" value={<span className="t-small">{formatDateTime(order.created_at)}</span>} />
              {/* RET-03 — faqat to'liq to'lanmagan sotuvda bor (qarz yo'q bo'lsa muddat ma'nosiz). */}
              {order.due_date ? (
                <DetailRow
                  label="To'lov muddati"
                  value={
                    <span
                      className="t-small"
                      style={new Date(order.due_date) < now ? { color: 'var(--danger-500)', fontWeight: 600 } : undefined}
                    >
                      {formatDateTime(order.due_date)}
                    </span>
                  }
                />
              ) : null}
            </CardBody>
          </Card>

          {/*
            E1 — POS-05 (left open by E2): the fiscal status, document number
            and the retry button are shown in the order details
            (`FiscalStatusBadge`/`fiscal.api.ts` existed but were rendered
            nowhere). The button needs `fiscal.retry`
            (`FiscalController.retry`).
          */}
          <Card>
            <CardHeader title="Fiskal holat" />
            <CardBody className="col gap-3">
              <DetailRow label="Holat" value={<FiscalStatusBadge value={order.fiscal_status ?? 'SOZLANMAGAN'} />} />
              {/* Every attempt, newest first: sale and refund receipts with their errors. */}
              {fiscalReceipts.map((receipt) => (
                <div key={receipt.id} className="col gap-1">
                  <DetailRow
                    label={FISCAL_RECEIPT_TYPE_LABEL[receipt.receipt_type]}
                    value={receipt.receipt_number ? (
                      <span className="t-small strong">{receipt.receipt_number}</span>
                    ) : (
                      <Badge className={FISCAL_STATUS_BADGE[receipt.status]}>{FISCAL_STATUS_LABEL[receipt.status]}</Badge>
                    )}
                  />
                  {receipt.error_message ? (
                    <span className="t-small" style={{ color: 'var(--danger-500)' }}>
                      {receipt.error_message}
                    </span>
                  ) : null}
                </div>
              ))}
              {/* A cancelled fiscalised sale needs a confirmed REFUND receipt; the
                  same retry endpoint re-sends it (`FiscalService.retry`). */}
              {canRetryFiscal && (order.fiscal_status !== 'MUVAFFAQIYATLI' || needsRefundRetry) ? (
                <Button
                  variant="secondary"
                  size="sm"
                  loading={retryFiscal.isPending}
                  onClick={handleRetryFiscal}
                >
                  {needsRefundRetry ? 'Qaytarish chekini qayta yuborish' : 'Qayta urinish'}
                </Button>
              ) : null}
            </CardBody>
          </Card>

          {/*
            D3 (ACCEPTANCE.md, D-bo'lim izohi) -- yetkazishga tayinlash.
            ADMIN/MENEJER -- yetkazuvchi tanlab tayinlaydi. O'ziga
            tayinlangan OMBORCHI -- "Yetkazildi" tugmasi va (yetkazish hali
            yakunlanmagan bo'lsa) mijoz telefoni/manzili -- bular javobda
            BOR BO'LSAGINA ko'rsatiladi (backendning kontekstli PII
            istisnosi -- boshqa buyurtmada yoki ro'yxatda bu maydonlar
            umuman kelmaydi).
          */}
          <Card>
            <CardHeader title="Yetkazish" />
            <CardBody className="col gap-3">
              <DetailRow label="Holat" value={<Badge>{DELIVERY_STATUS_LABEL[deliveryStatus]}</Badge>} />
              <DetailRow
                label="Yetkazuvchi"
                value={<span className="t-body-strong">{order.delivery_user?.full_name ?? '—'}</span>}
              />

              {hasDeliveryContact ? (
                <>
                  {order.customer?.phone ? (
                    <DetailRow label="Mijoz telefoni" value={<span className="t-small">{order.customer.phone}</span>} />
                  ) : null}
                  {order.customer?.address ? (
                    <DetailRow label="Yetkazish manzili" value={<span className="t-small">{order.customer.address}</span>} />
                  ) : null}
                </>
              ) : null}

              {canAssignDelivery && !isCancelled ? (
                <div className="col gap-2">
                  <Select
                    value={deliveryUserId}
                    onChange={(e) => setDeliveryUserId(e.target.value ? Number(e.target.value) : '')}
                    disabled={candidatesQuery.isLoading}
                    aria-label="Yetkazuvchi tanlash"
                  >
                    <option value="">Yetkazuvchi tanlang...</option>
                    {candidates.map((c) => (
                      <option key={c.id} value={c.id}>{c.full_name} ({c.role})</option>
                    ))}
                  </Select>
                  <Button
                    variant="secondary"
                    block
                    loading={assignDelivery.isPending}
                    onClick={handleAssignDelivery}
                  >
                    Tayinlash
                  </Button>
                </div>
              ) : null}

              {canCompleteDelivery ? (
                <Button variant="primary" block loading={completeDelivery.isPending} onClick={handleCompleteDelivery}>
                  Yetkazildi
                </Button>
              ) : null}
            </CardBody>
          </Card>

          {showOrderMoney ? (
          <Card>
            <CardHeader title="To'lov" />
            <CardBody className="col gap-3">
              <DetailRow label="Jami summa" value={<Num>{formatMoney(order.total_amount ?? 0)}</Num>} />
              <DetailRow label="To'langan" value={<Num tone="success">{formatMoney(order.paid_amount ?? 0)}</Num>} />
              <DetailRow label="Qolgan" value={<span className="t-h3" style={{ color: 'var(--danger-500)' }}>{formatMoney(remaining)}</span>} />
              {/* SEC-05 — add payment (`orders.payments.create`) */}
              {remaining > 0 && canTakePayment ? (
                <Button variant="primary" block onClick={openPaymentModal}>To'lov qo'shish</Button>
              ) : null}
            </CardBody>
          </Card>
          ) : null}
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

      {/* POS-02 — ekranda ko'rinmaydi (`.receipt-print`), faqat chop etishda. */}
      {/* No receipt without money fields (OMBORCHI, ADR-12): it would print zeros. */}
      {showOrderMoney ? <ReceiptPrint order={order} fiscalReceipt={saleReceipt ?? null} refundReceipt={confirmedRefund ?? null} /> : null}
    </>
  );
}
