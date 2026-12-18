/** ADR-15/16 — Payme transactions of all stores (read only). */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Badge, Breadcrumb, EmptyState, ErrorBlock, PageHeader, Pagination, Select, Table, TableSkeleton, TableToolbar,
  TableWrap,
} from '@/shared/ui';
import { apiErrorMessage } from '@/shared/lib/api';
import { formatDateTime, formatMoney } from '@/shared/lib/format';
import { usePageClamp } from '@/shared/hooks';
import { PAYME_STATE_LABEL, type PaymeState } from '@/shared/types/subscription';
import { useSuperadminPayments } from './superadmin-billing.api';

const LIMIT = 20;
const STATES: PaymeState[] = [1, 2, -1, -2];
const STATE_BADGE: Record<PaymeState, string> = {
  1: 'badge--qisman', 2: 'badge--tolangan', [-1]: 'badge--bekor', [-2]: 'badge--bekor',
};

export default function SuperadminPaymentsPage() {
  const [page, setPage] = useState(1);
  const [state, setState] = useState('');
  const query = useSuperadminPayments({ page, limit: LIMIT, state: state || undefined });
  usePageClamp(page, query.data?.meta, setPage);
  const rows = query.data?.data ?? [];

  return (
    <>
      <Breadcrumb items={[{ label: 'Boshqaruv paneli', to: '/superadmin' }, { label: "To'lovlar" }]} />
      <PageHeader title="To'lovlar" subtitle="Payme tranzaksiyalari" />

      <TableToolbar
        filters={
          <div className="w-[200px]">
            <Select aria-label="Holat bo'yicha filtr" value={state} onChange={(e) => { setState(e.target.value); setPage(1); }}>
              <option value="">Hammasi</option>
              {STATES.map((s) => <option key={s} value={s}>{PAYME_STATE_LABEL[s]}</option>)}
            </Select>
          </div>
        }
      />

      {query.isError ? (
        <ErrorBlock message={apiErrorMessage(query.error)} onRetry={() => query.refetch()} />
      ) : (
        <TableWrap>
          <Table>
            <thead>
              <tr><th>Sana</th><th>Do'kon</th><th>Tarif</th><th>Hisob-faktura</th><th>Payme ID</th><th>Summa</th><th>Holat</th></tr>
            </thead>
            {query.isLoading ? (
              <TableSkeleton rows={5} cols={7} />
            ) : (
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id}>
                    <td>{formatDateTime(p.created_at)}</td>
                    <td><Link to={`/superadmin/stores/${p.store_id}`}>{p.store_name}</Link></td>
                    <td>{p.tariff_name ?? '—'}</td>
                    <td>№{p.invoice_id}</td>
                    <td>{p.payme_id}</td>
                    <td>{formatMoney(p.amount)}</td>
                    <td><Badge className={STATE_BADGE[p.state]}>{PAYME_STATE_LABEL[p.state]}</Badge></td>
                  </tr>
                ))}
              </tbody>
            )}
          </Table>
        </TableWrap>
      )}
      {!query.isLoading && !query.isError && rows.length === 0 ? <EmptyState title="To'lov topilmadi" /> : null}
      {query.data ? (
        <Pagination
          page={query.data.meta.page} totalPages={query.data.meta.totalPages} total={query.data.meta.total}
          limit={LIMIT} onChange={setPage} itemLabel="to'lov"
        />
      ) : null}
    </>
  );
}
