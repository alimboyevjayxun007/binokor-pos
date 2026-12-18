/** ADR-15/16 — "Obuna" block of the store detail page: assign tariff, period, status; restrict / unrestrict. */
import { useState } from 'react';
import { Lock, Unlock } from 'lucide-react';
import {
  Badge, Button, Card, CardHeader, ConfirmModal, ErrorBlock, Field, Input, LoadingBlock, Select, toast,
} from '@/shared/ui';
import { apiErrorMessage } from '@/shared/lib/api';
import { formatDate, toInputDate } from '@/shared/lib/format';
import {
  RESTRICTED_REASON_LABEL, SUBSCRIPTION_STATUS_BADGE, SUBSCRIPTION_STATUS_LABEL, type SubscriptionStatus,
  type SuperadminStoreSubscription,
} from '@/shared/types/subscription';
import { daysLeftText, limitText } from '@/features/subscription/subscription.util';
import {
  useAssignSubscription, useSetStoreRestricted, useStoreSubscription, useSuperadminTariffs,
  type AssignSubscriptionPayload,
} from './superadmin-billing.api';

const STATUSES = Object.keys(SUBSCRIPTION_STATUS_LABEL) as SubscriptionStatus[];

export function StoreSubscriptionSection({ storeId }: { storeId: number }) {
  const subQuery = useStoreSubscription(storeId);
  return (
    <Card>
      <CardHeader title="Obuna" />
      {subQuery.isLoading ? (
        <LoadingBlock label="Obuna yuklanmoqda..." />
      ) : subQuery.isError || !subQuery.data ? (
        <ErrorBlock message={apiErrorMessage(subQuery.error)} onRetry={() => subQuery.refetch()} />
      ) : (
        // `key` re-seeds the form whenever the server copy changes.
        <SubscriptionForm
          key={`${subQuery.data.tariff_id}|${subQuery.data.period_end}|${subQuery.data.status}`}
          storeId={storeId}
          sub={subQuery.data}
        />
      )}
    </Card>
  );
}

function SubscriptionForm({ storeId, sub }: { storeId: number; sub: SuperadminStoreSubscription }) {
  const tariffs = useSuperadminTariffs({ page: 1, limit: 100, sortBy: 'sort_order', sortOrder: 'ASC' });
  const assign = useAssignSubscription(storeId);
  const restrict = useSetStoreRestricted();

  const [tariffId, setTariffId] = useState(sub.tariff_id ? String(sub.tariff_id) : '');
  const [periodEnd, setPeriodEnd] = useState(sub.period_end ? toInputDate(sub.period_end) : '');
  const [status, setStatus] = useState<string>(sub.status ?? '');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function save() {
    const payload: AssignSubscriptionPayload = {};
    if (tariffId && Number(tariffId) !== sub.tariff_id) payload.tariff_id = Number(tariffId);
    if (periodEnd && periodEnd !== (sub.period_end ? toInputDate(sub.period_end) : '')) {
      payload.period_end = new Date(`${periodEnd}T23:59:59`).toISOString();
    }
    if (status && status !== sub.status) payload.status = status as SubscriptionStatus;
    if (Object.keys(payload).length === 0) return setError("O'zgartirilgan maydon yo'q.");
    setError(null);
    assign.mutate(payload, {
      onSuccess: () => toast.success('Obuna saqlandi'),
      onError: (err) => setError(apiErrorMessage(err)),
    });
  }

  function toggleRestricted() {
    const next = !sub.access_restricted;
    restrict.mutate({ storeId, restrict: next }, {
      onSuccess: () => {
        toast.success(next ? "Do'kon cheklandi" : 'Cheklov olib tashlandi');
        setConfirmOpen(false);
      },
      onError: (err) => toast.error(apiErrorMessage(err)),
    });
  }

  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between">
        <span className="t-small muted">Holat</span>
        <span className="flex gap-2">
          {sub.status ? <Badge className={SUBSCRIPTION_STATUS_BADGE[sub.status]}>{SUBSCRIPTION_STATUS_LABEL[sub.status]}</Badge> : <span className="t-small">—</span>}
          {sub.access_restricted ? (
            <Badge className="badge--bekor">
              Cheklangan{sub.restricted_reason ? ` (${RESTRICTED_REASON_LABEL[sub.restricted_reason]})` : ''}
            </Badge>
          ) : null}
        </span>
      </div>
      <div className="flex items-center justify-between">
        <span className="t-small muted">Tarif</span>
        <span className="t-small">{sub.tariff?.name ?? '—'}</span>
      </div>
      <div className="flex items-center justify-between">
        <span className="t-small muted">Tugash sanasi</span>
        <span className="t-small">{formatDate(sub.period_end)} ({daysLeftText(sub.days_left)})</span>
      </div>
      <div className="flex items-center justify-between">
        <span className="t-small muted">Foydalanish</span>
        <span className="t-small">
          F {sub.usage.users}/{limitText(sub.limits.max_users)}, O {sub.usage.warehouses}/{limitText(sub.limits.max_warehouses)},
          M {sub.usage.products}/{limitText(sub.limits.max_products)}
        </span>
      </div>

      <Field label="Tarif tayinlash" htmlFor="sub-tariff">
        <Select id="sub-tariff" value={tariffId} onChange={(e) => setTariffId(e.target.value)}>
          <option value="">Tanlang</option>
          {(tariffs.data?.data ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </Select>
      </Field>
      <Field label="Tugash sanasi" htmlFor="sub-period-end">
        <Input id="sub-period-end" type="date" value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} />
      </Field>
      <Field label="Obuna holati" htmlFor="sub-status">
        <Select id="sub-status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Tanlang</option>
          {STATUSES.map((s) => <option key={s} value={s}>{SUBSCRIPTION_STATUS_LABEL[s]}</option>)}
        </Select>
      </Field>
      {error ? <p className="field__error" role="alert">{error}</p> : null}
      <div className="flex gap-2">
        <Button variant="primary" loading={assign.isPending} onClick={save}>Obunani saqlash</Button>
        <Button
          variant={sub.access_restricted ? 'secondary' : 'danger'}
          icon={sub.access_restricted ? <Unlock size={16} /> : <Lock size={16} />}
          onClick={() => setConfirmOpen(true)}
        >
          {sub.access_restricted ? 'Cheklovni olib tashlash' : "Do'konni cheklash"}
        </Button>
      </div>

      <ConfirmModal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={toggleRestricted}
        title={sub.access_restricted ? 'Cheklovni olib tashlash' : "Do'konni cheklash"}
        description={
          sub.access_restricted
            ? "Do'kon yana to'liq ishlay boshlaydi."
            : "Do'kon xodimlari obuna to'lanmaguncha ishlay olmaydi. Ma'lumotlar o'chirilmaydi."
        }
        confirmLabel={sub.access_restricted ? 'Olib tashlash' : 'Cheklash'}
        loading={restrict.isPending}
      />
    </div>
  );
}
