/** ADR-15/16 — all store subscriptions: status filter, days left, restrict / unrestrict. */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Lock, Search, Unlock } from 'lucide-react';
import {
  Badge, Breadcrumb, ConfirmModal, EmptyState, ErrorBlock, Input, PageHeader, Pagination, Select, Table,
  TableSkeleton, TableToolbar, TableWrap, toast,
} from '@/shared/ui';
import { apiErrorMessage } from '@/shared/lib/api';
import { formatDate } from '@/shared/lib/format';
import { usePageClamp } from '@/shared/hooks';
import {
  RESTRICTED_REASON_LABEL, SUBSCRIPTION_STATUS_BADGE, SUBSCRIPTION_STATUS_LABEL, type SubscriptionListItem,
  type SubscriptionStatus,
} from '@/shared/types/subscription';
import { daysLeftText } from '@/features/subscription/subscription.util';
import { useSetStoreRestricted, useSuperadminSubscriptions } from './superadmin-billing.api';

const LIMIT = 20;
const STATUSES = Object.keys(SUBSCRIPTION_STATUS_LABEL) as SubscriptionStatus[];

export default function SuperadminSubscriptionsPage() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [target, setTarget] = useState<SubscriptionListItem | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => { setSearch(searchInput.trim()); setPage(1); }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const query = useSuperadminSubscriptions({ page, limit: LIMIT, status: status || undefined, search: search || undefined });
  usePageClamp(page, query.data?.meta, setPage);
  const restrict = useSetStoreRestricted();
  const rows = query.data?.data ?? [];

  function confirm() {
    if (!target) return;
    const next = !target.access_restricted;
    restrict.mutate({ storeId: target.store_id, restrict: next }, {
      onSuccess: () => {
        toast.success(next ? "Do'kon cheklandi" : "Cheklov olib tashlandi");
        setTarget(null);
      },
      onError: (err) => toast.error(apiErrorMessage(err)),
    });
  }

  return (
    <>
      <Breadcrumb items={[{ label: 'Boshqaruv paneli', to: '/superadmin' }, { label: 'Obunalar' }]} />
      <PageHeader title="Obunalar" subtitle="Barcha do'konlar obunasi" />

      <TableToolbar
        filters={
          <div className="w-[200px]">
            <Select aria-label="Holat bo'yicha filtr" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
              <option value="">Hammasi</option>
              {STATUSES.map((s) => <option key={s} value={s}>{SUBSCRIPTION_STATUS_LABEL[s]}</option>)}
            </Select>
          </div>
        }
      >
        <div className="relative w-[280px]">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--neutral-400)' }} />
          <Input
            aria-label="Do'konlarni qidirish" placeholder="Do'kon nomi" className="input--icon-left"
            value={searchInput} onChange={(e) => setSearchInput(e.target.value)}
          />
        </div>
      </TableToolbar>

      {query.isError ? (
        <ErrorBlock message={apiErrorMessage(query.error)} onRetry={() => query.refetch()} />
      ) : (
        <TableWrap>
          <Table>
            <thead>
              <tr><th>Do'kon</th><th>Tarif</th><th>Holat</th><th>Tugash sanasi</th><th>Qolgan kun</th><th>Kirish</th><th></th></tr>
            </thead>
            {query.isLoading ? (
              <TableSkeleton rows={5} cols={7} />
            ) : (
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td><Link to={`/superadmin/stores/${r.store_id}`}>{r.store_name}</Link></td>
                    <td>{r.tariff_name ?? '—'}</td>
                    <td>{r.status ? <Badge className={SUBSCRIPTION_STATUS_BADGE[r.status]}>{SUBSCRIPTION_STATUS_LABEL[r.status]}</Badge> : '—'}</td>
                    <td>{formatDate(r.period_end)}</td>
                    <td>{daysLeftText(r.days_left)}</td>
                    <td>
                      {r.access_restricted ? (
                        <Badge className="badge--bekor">
                          Cheklangan{r.restricted_reason ? ` (${RESTRICTED_REASON_LABEL[r.restricted_reason]})` : ''}
                        </Badge>
                      ) : <Badge className="badge--yetkazilgan">Ochiq</Badge>}
                    </td>
                    <td>
                      <button
                        type="button" className="icon-btn"
                        aria-label={`${r.store_name}: ${r.access_restricted ? 'cheklovni olib tashlash' : 'cheklash'}`}
                        onClick={() => setTarget(r)}
                      >
                        {r.access_restricted ? <Unlock size={16} /> : <Lock size={16} />}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            )}
          </Table>
        </TableWrap>
      )}
      {!query.isLoading && !query.isError && rows.length === 0 ? <EmptyState title="Obuna topilmadi" /> : null}
      {query.data ? (
        <Pagination
          page={query.data.meta.page} totalPages={query.data.meta.totalPages} total={query.data.meta.total}
          limit={LIMIT} onChange={setPage} itemLabel="obuna"
        />
      ) : null}

      <ConfirmModal
        open={!!target}
        onClose={() => setTarget(null)}
        onConfirm={confirm}
        title={target?.access_restricted ? 'Cheklovni olib tashlash' : "Do'konni cheklash"}
        description={
          target?.access_restricted
            ? `"${target?.store_name}" do'koni yana to'liq ishlay boshlaydi.`
            : `"${target?.store_name}" xodimlari obunani to'lamaguncha ishlay olmaydi. Ma'lumotlar o'chirilmaydi.`
        }
        confirmLabel={target?.access_restricted ? 'Olib tashlash' : 'Cheklash'}
        loading={restrict.isPending}
      />
    </>
  );
}
