/**
 * ADR-15/16 — store subscription: current plan, limits and usage, plans to pay
 * for (Payme checkout or card), invoices. Open to ADMIN and MENEJER
 * (`subscription.read`); paying needs `subscription.pay` (ADMIN).
 */
import { useState } from 'react';
import { CreditCard, ExternalLink, TriangleAlert } from 'lucide-react';
import {
  Badge, Button, Card, CardHeader, EmptyState, ErrorBlock, LoadingBlock, PageHeader, Pagination, Table,
  TableSkeleton, TableWrap, toast,
} from '@/shared/ui';
import { apiErrorMessage } from '@/shared/lib/api';
import { formatDate, formatDateTime, formatMoney } from '@/shared/lib/format';
import { redirectTo } from '@/shared/lib/navigation';
import { usePageClamp } from '@/shared/hooks';
import { useAuth } from '@/features/auth/auth.store';
import { can } from '@/features/auth/permissions';
import {
  INVOICE_STATUS_BADGE, INVOICE_STATUS_LABEL, RESTRICTED_REASON_LABEL, SUBSCRIPTION_STATUS_BADGE,
  SUBSCRIPTION_STATUS_LABEL, type TariffView,
} from '@/shared/types/subscription';
import { CardPaymentModal } from './CardPaymentModal';
import { useCreateInvoice, useInvoices, useSubscription, useSubscriptionTariffs } from './subscription.api';
import { daysLeftText, limitText, paymentErrorMessage } from './subscription.util';

const INVOICE_LIMIT = 10;

export default function SubscriptionPage() {
  const user = useAuth((s) => s.user);
  const canPay = can(user, 'subscription.pay');

  const subQuery = useSubscription();
  const tariffsQuery = useSubscriptionTariffs();
  const [page, setPage] = useState(1);
  const invoicesQuery = useInvoices({ page, limit: INVOICE_LIMIT });
  usePageClamp(page, invoicesQuery.data?.meta, setPage);

  const createInvoice = useCreateInvoice();
  const [payingId, setPayingId] = useState<number | null>(null);
  const [cardTariff, setCardTariff] = useState<TariffView | null>(null);

  function payWithPayme(tariff: TariffView) {
    setPayingId(tariff.id);
    createInvoice.mutate(tariff.id, {
      onSuccess: (invoice) => {
        if (invoice.checkout_url) {
          redirectTo(invoice.checkout_url);
        } else {
          toast.error("To'lov havolasi olinmadi", "Hisob-faktura yaratildi, lekin Payme havolasi yo'q.");
        }
      },
      onError: (err) => toast.error("To'lovni boshlab bo'lmadi", paymentErrorMessage(err)),
      onSettled: () => setPayingId(null),
    });
  }

  const sub = subQuery.data;

  return (
    <>
      <PageHeader title="Obuna" subtitle="Joriy tarif, to'lovlar va hisob-fakturalar" />

      {subQuery.isLoading ? (
        <LoadingBlock label="Obuna yuklanmoqda..." />
      ) : subQuery.isError || !sub ? (
        <ErrorBlock message={apiErrorMessage(subQuery.error)} onRetry={() => subQuery.refetch()} />
      ) : (
        <Card>
          <CardHeader
            title="Joriy obuna"
            action={sub.status ? <Badge className={SUBSCRIPTION_STATUS_BADGE[sub.status]}>{SUBSCRIPTION_STATUS_LABEL[sub.status]}</Badge> : null}
          />
          <div className="flex flex-col gap-3 p-4">
            {sub.access_restricted ? (
              <div className="flex items-center gap-2" role="alert" style={{ color: 'var(--danger-500)' }}>
                <TriangleAlert size={18} aria-hidden />
                <span className="t-body-strong">
                  {sub.restricted_reason === 'MANUAL'
                    ? "Do'kon qo'lda cheklangan. Administratorga murojaat qiling."
                    : "Obuna muddati tugagan. Davom etish uchun tarifni to'lang."}
                </span>
                {sub.restricted_reason ? <span className="t-small muted">({RESTRICTED_REASON_LABEL[sub.restricted_reason]})</span> : null}
              </div>
            ) : null}
            <div className="flex items-center justify-between">
              <span className="t-small muted">Tarif</span>
              <span className="t-small">{sub.tariff?.name ?? '—'}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="t-small muted">Amal qilish muddati</span>
              <span className="t-small">{formatDate(sub.period_end)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="t-small muted">Qolgan kun</span>
              <span className="t-small" data-testid="days-left">{daysLeftText(sub.days_left)}</span>
            </div>
            <TableWrap>
              <Table>
                <thead>
                  <tr><th>Resurs</th><th>Ishlatilgan</th><th>Limit</th></tr>
                </thead>
                <tbody>
                  <tr><td>Foydalanuvchilar</td><td>{sub.usage.users}</td><td>{limitText(sub.limits.max_users)}</td></tr>
                  <tr><td>Omborlar</td><td>{sub.usage.warehouses}</td><td>{limitText(sub.limits.max_warehouses)}</td></tr>
                  <tr><td>Mahsulotlar</td><td>{sub.usage.products}</td><td>{limitText(sub.limits.max_products)}</td></tr>
                </tbody>
              </Table>
            </TableWrap>
          </div>
        </Card>
      )}

      <div className="mt-5" />
      <Card>
        <CardHeader title="Tariflar" />
        {tariffsQuery.isLoading ? (
          <LoadingBlock label="Tariflar yuklanmoqda..." />
        ) : tariffsQuery.isError ? (
          <ErrorBlock message={apiErrorMessage(tariffsQuery.error)} onRetry={() => tariffsQuery.refetch()} />
        ) : !tariffsQuery.data?.length ? (
          <EmptyState title="Tariflar yo'q" description="Hozircha faol tarif mavjud emas." />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4">
            {tariffsQuery.data.map((tariff) => (
              <section key={tariff.id} className="flex flex-col gap-2 p-4 rounded-md" aria-label={`Tarif ${tariff.name}`}
                style={{ border: '1px solid var(--border, var(--neutral-100))' }}>
                <h3 className="t-body-strong">{tariff.name}</h3>
                {tariff.description ? <p className="t-small muted">{tariff.description}</p> : null}
                <p className="t-body-strong">{formatMoney(tariff.price)} <span className="t-small muted">/ {tariff.period_days} kun</span></p>
                <ul className="t-small">
                  <li>Foydalanuvchilar: {limitText(tariff.max_users)}</li>
                  <li>Omborlar: {limitText(tariff.max_warehouses)}</li>
                  <li>Mahsulotlar: {limitText(tariff.max_products)}</li>
                </ul>
                {canPay ? (
                  <div className="flex flex-col gap-2 mt-2">
                    <Button
                      variant="primary" icon={<ExternalLink size={16} />}
                      loading={payingId === tariff.id} disabled={tariff.price <= 0}
                      onClick={() => payWithPayme(tariff)}
                    >
                      Payme orqali to'lash
                    </Button>
                    <Button
                      variant="secondary" icon={<CreditCard size={16} />} disabled={tariff.price <= 0}
                      onClick={() => setCardTariff(tariff)}
                    >
                      Karta bilan to'lash
                    </Button>
                  </div>
                ) : null}
              </section>
            ))}
          </div>
        )}
      </Card>

      <div className="mt-5" />
      <Card>
        <CardHeader title="Hisob-fakturalar" />
        {invoicesQuery.isError ? (
          <ErrorBlock message={apiErrorMessage(invoicesQuery.error)} onRetry={() => invoicesQuery.refetch()} />
        ) : (
          <TableWrap>
            <Table>
              <thead>
                <tr><th>№</th><th>Tarif</th><th>Summa</th><th>Muddat</th><th>Holat</th><th>Yaratilgan</th><th>To'langan</th></tr>
              </thead>
              {invoicesQuery.isLoading ? (
                <TableSkeleton rows={3} cols={7} />
              ) : (
                <tbody>
                  {(invoicesQuery.data?.data ?? []).map((inv) => (
                    <tr key={inv.id}>
                      <td>{inv.id}</td>
                      <td>{inv.tariff_name}</td>
                      <td>{formatMoney(inv.amount)}</td>
                      <td>{inv.period_days} kun</td>
                      <td><Badge className={INVOICE_STATUS_BADGE[inv.status]}>{INVOICE_STATUS_LABEL[inv.status]}</Badge></td>
                      <td>{formatDateTime(inv.created_at)}</td>
                      <td>{inv.paid_at ? formatDateTime(inv.paid_at) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              )}
            </Table>
          </TableWrap>
        )}
        {!invoicesQuery.isLoading && !invoicesQuery.isError && !invoicesQuery.data?.data.length ? (
          <EmptyState title="Hisob-faktura yo'q" description="To'lov boshlanganda hisob-faktura shu yerda paydo bo'ladi." />
        ) : null}
        {invoicesQuery.data ? (
          <Pagination
            page={invoicesQuery.data.meta.page} totalPages={invoicesQuery.data.meta.totalPages}
            total={invoicesQuery.data.meta.total} limit={INVOICE_LIMIT} onChange={setPage}
            itemLabel="hisob-faktura"
          />
        ) : null}
      </Card>

      {canPay ? <CardPaymentModal tariff={cardTariff} onClose={() => setCardTariff(null)} /> : null}
    </>
  );
}
