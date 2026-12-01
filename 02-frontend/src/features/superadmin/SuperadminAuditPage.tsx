/**
 * B.5 (SA-PANEL-SPEC.md) — AUD-02: barcha do'konlar auditi, bitta ro'yxatda.
 *
 * `AuditLogsPage.tsx` (ADMIN, bitta do'kon) bilan 80% bir xil — farqi: "Do'kon"
 * ustuni/filtri va superadmin-maxsus harakat kodlari uchun `badge--tasdiqlangan`
 * ("oltin/binafsha", mavjud klass qayta ishlatiladi). Qolgan filtrlar/diff
 * ko'rinishi AYNAN BIR XIL — DRY uchun umumiy komponentga chiqarish TAVSIYA
 * etilgan (spetsifikatsiya B.5), lekin MAJBURIY emas — vaqt tanqisligi
 * tufayli bu yerda mustaqil, lekin funksional talabga TO'LIQ javob beradigan
 * yozuv tanlandi.
 *
 * `GET /audit-logs` endi ADMIN VA SUPERADMIN ikkisiga ham ochiq
 * (backend, 2026-11-27 tasdiqlangan) — SUPERADMIN uchun `store_id`
 * bo'yicha MAJBURIY filtr YO'Q (barcha do'konlar bitta ro'yxatda),
 * ixtiyoriy `?storeId=` bilan toraytirish mumkin. Javobda `store`
 * relationi (`{id, name} | null`) bor — `store === null` → "Platforma"
 * (AUD-02 chekka holati, "—" EMAS).
 */
import { useState } from 'react';
import {
  Badge, Breadcrumb, ErrorBlock, Field, Input, PageHeader, Pagination, Select, Table,
  TableSkeleton, TableToolbar, TableWrap, EmptyState,
} from '@/shared/ui';
import { formatDateTime, formatMoney } from '@/shared/lib/format';
import type { AuditLog } from '@/shared/types/domain';
import { usePageClamp } from '@/shared/hooks';
import { useSuperadminAudit, useSuperadminStores } from './superadmin.api';

const MONEY_FIELD_PATTERN = /price|amount|debt|discount|total|paid|sum|balance/i;

function formatDiffValue(key: string, value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'number' && MONEY_FIELD_PATTERN.test(key)) return formatMoney(value);
  if (typeof value === 'boolean') return value ? 'ha' : "yo'q";
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function AuditChange({ log }: { log: AuditLog }) {
  const oldValue = log.old_value;
  const newValue = log.new_value;
  if (!oldValue && !newValue) return <span className="t-caption muted">—</span>;
  const keys = Array.from(new Set([...(oldValue ? Object.keys(oldValue) : []), ...(newValue ? Object.keys(newValue) : [])]));
  return (
    <div className="flex flex-col gap-0.5">
      {keys.map((key) => (
        <div key={key} className="t-caption">
          <strong>{key}</strong>{': '}
          {oldValue ? formatDiffValue(key, oldValue[key]) : '—'}{' → '}
          {newValue ? formatDiffValue(key, newValue[key]) : '—'}
        </div>
      ))}
    </div>
  );
}

/** AUD-03/PRM-04/AUD-04 — superadmin harakat kodlari, mavjud "oltin" klass bilan ajratiladi. */
const SUPERADMIN_ACTIONS = new Set([
  'STORE_CREATED', 'STORE_DEACTIVATED', 'STORE_REACTIVATED',
  'USER_ASSIGNED_TO_STORE', 'USER_REMOVED_FROM_STORE',
  'PERMISSION_GRANTED', 'PERMISSION_REVOKED', 'PERMISSION_RESET', 'STORE_SELECTED',
]);

function actionBadgeClass(action: string): string {
  if (SUPERADMIN_ACTIONS.has(action)) return 'badge--tasdiqlangan';
  if (action.includes('FAILED')) return 'badge--bekor';
  if (action === 'DELETE') return 'badge--bekor';
  if (action === 'CREATE' || action === 'REGISTER' || action === 'LOGIN_SUCCESS') return 'badge--yetkazilgan';
  return 'badge--qisman';
}

function methodBadgeClass(method: string): string {
  switch (method) {
    case 'DELETE': return 'badge--bekor';
    case 'POST': return 'badge--yetkazilgan';
    default: return 'badge--qisman';
  }
}

export default function SuperadminAuditPage() {
  const [page, setPage] = useState(1);
  const [storeId, setStoreId] = useState('');
  const [entity, setEntity] = useState('');
  const [entityId, setEntityId] = useState('');
  const [action, setAction] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const storesQuery = useSuperadminStores({ page: 1, limit: 200 });

  const { data, isLoading, isError, refetch } = useSuperadminAudit({
    page, limit: 20,
    storeId: storeId || undefined,
    entity: entity || undefined,
    entity_id: entityId || undefined,
    action: action || undefined,
    from: from ? new Date(from).toISOString() : undefined,
    to: to ? new Date(`${to}T23:59:59.999Z`).toISOString() : undefined,
  });

  const rows = data?.data ?? [];
  const meta = data?.meta;
  usePageClamp(page, meta, setPage);
  const storeOptions = storesQuery.data?.data ?? [];

  return (
    <>
      <Breadcrumb items={[{ label: 'Boshqaruv paneli', to: '/superadmin' }, { label: 'Audit (barcha do\'konlar)' }]} />

      <PageHeader
        title="Audit jurnali — barcha do'konlar"
        subtitle={`Jami ${meta?.total ?? 0} ta yozuv`}
      />

      <div className="flex flex-col gap-5">
        <TableToolbar
          filters={
            <div className="flex gap-3 items-end flex-wrap">
              <div className="w-[190px]">
                <Field label="Do'kon" htmlFor="audit-store">
                  <Select id="audit-store" value={storeId} onChange={(e) => { setStoreId(e.target.value); setPage(1); }}>
                    <option value="">Barcha do'konlar</option>
                    {storeOptions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </Select>
                </Field>
              </div>
              <div className="w-[170px]">
                <Field label="Modul" htmlFor="audit-entity">
                  <Input id="audit-entity" value={entity} onChange={(e) => { setEntity(e.target.value.trim()); setPage(1); }} />
                </Field>
              </div>
              <div className="w-[130px]">
                <Field label="Yozuv ID" htmlFor="audit-entity-id">
                  <Input id="audit-entity-id" value={entityId} onChange={(e) => { setEntityId(e.target.value.trim()); setPage(1); }} />
                </Field>
              </div>
              <div className="w-[190px]">
                <Field label="Harakat" htmlFor="audit-action">
                  <Input id="audit-action" value={action} onChange={(e) => { setAction(e.target.value.trim()); setPage(1); }} />
                </Field>
              </div>
              <div className="w-[150px]">
                <Field label="Sanadan" htmlFor="audit-from">
                  <Input id="audit-from" type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} />
                </Field>
              </div>
              <div className="w-[150px]">
                <Field label="Sanagacha" htmlFor="audit-to">
                  <Input id="audit-to" type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} />
                </Field>
              </div>
            </div>
          }
        />

        {isError ? (
          <ErrorBlock message="Audit jurnalini yuklab bo'lmadi." onRetry={() => refetch()} />
        ) : (
          <TableWrap>
            {isLoading ? (
              <Table>
                <thead><tr><th>Vaqt</th><th>Foydalanuvchi</th><th>Harakat</th><th>Do'kon</th><th>Modul</th><th>So'rov</th><th>Holat</th><th>O'zgarish</th></tr></thead>
                <TableSkeleton rows={10} cols={8} />
              </Table>
            ) : rows.length === 0 ? (
              <EmptyState title="Yozuvlar topilmadi" description="Filtr shartlarini o'zgartirib ko'ring." />
            ) : (
              <>
                <Table>
                  <thead><tr><th>Vaqt</th><th>Foydalanuvchi</th><th>Harakat</th><th>Do'kon</th><th>Modul</th><th>So'rov</th><th>Holat</th><th>O'zgarish</th></tr></thead>
                  <tbody>
                    {rows.map((log) => (
                      <tr key={log.id}>
                        <td className="whitespace-nowrap">{formatDateTime(log.created_at)}</td>
                        <td>
                          {log.user ? (
                            <div className="flex flex-col">
                              <span>{log.user.full_name}</span>
                              <span className="t-caption muted">{log.user_role ?? ''}</span>
                            </div>
                          ) : <span className="t-caption muted">—</span>}
                        </td>
                        <td><Badge className={actionBadgeClass(log.action)}>{log.action}</Badge></td>
                        {/* AUD-02 chekka holati — `store IS NULL` → "Platforma" matni, "—"/null EMAS. */}
                        <td>{log.store ? log.store.name : 'Platforma'}</td>
                        <td>{`${log.entity}${log.entity_id ? ` #${log.entity_id}` : ''}`}</td>
                        <td className="whitespace-nowrap">
                          <Badge className={methodBadgeClass(log.method)}>{log.method}</Badge>{' '}
                          <span className="t-caption muted">{log.path}</span>
                        </td>
                        <td>{log.status_code}</td>
                        <td><AuditChange log={log} /></td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
                {meta ? <Pagination page={page} totalPages={meta.totalPages} total={meta.total} limit={meta.limit} onChange={setPage} itemLabel="yozuv" /> : null}
              </>
            )}
          </TableWrap>
        )}
      </div>
    </>
  );
}
