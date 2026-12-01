/**
 * SYS-02 — Audit jurnali sahifasi (faqat ADMIN).
 *
 * Kim, qachon, qaysi amalni (CREATE/UPDATE/DELETE/LOGIN_*) bajarganini
 * ko'rish uchun — ichki firibgarlik/o'g'irlikni tekshirish, kimning narx
 * o'zgartirgani yoki buyurtmani bekor qilgani haqidagi savollarga javob.
 * Marshrut: `/audit-logs` (`router.tsx`, `RequireRole roles={['ADMIN']}`).
 */
import { useState } from 'react';
import { usePageClamp } from '@/shared/hooks';
import {
  Badge, ErrorBlock, Pagination, PageHeader, Breadcrumb, Select, Input, Field,
  Table, TableSkeleton, TableToolbar, TableWrap, EmptyState,
} from '@/shared/ui';
import { formatDateTime, formatMoney } from '@/shared/lib/format';
import type { AuditLog } from '@/shared/types/domain';
import { useAuditLogs } from './audit-logs.api';

/** Pul/summa ko'rinishidagi maydonlar — diffda `formatMoney` bilan ko'rsatiladi. */
const MONEY_FIELD_PATTERN = /price|amount|debt|discount|total|paid|sum|balance/i;

/** Bir maydon qiymatini (eski yoki yangi) o'qilishi oson matnga aylantiradi. */
function formatDiffValue(key: string, value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'number' && MONEY_FIELD_PATTERN.test(key)) return formatMoney(value);
  if (typeof value === 'boolean') return value ? 'ha' : "yo'q";
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

/** `old_value`/`new_value` dan "maydon: eski → yangi" ko'rinishidagi qatorlarni yasaydi. */
function AuditChange({ log }: { log: AuditLog }) {
  const oldValue = log.old_value;
  const newValue = log.new_value;
  if (!oldValue && !newValue) return <span className="t-caption muted">—</span>;

  const keys = Array.from(new Set([
    ...(oldValue ? Object.keys(oldValue) : []),
    ...(newValue ? Object.keys(newValue) : []),
  ]));

  return (
    <div className="flex flex-col gap-0.5">
      {keys.map((key) => (
        <div key={key} className="t-caption">
          <strong>{key}</strong>
          {': '}
          {oldValue ? formatDiffValue(key, oldValue[key]) : '—'}
          {' → '}
          {newValue ? formatDiffValue(key, newValue[key]) : '—'}
        </div>
      ))}
    </div>
  );
}

const ACTION_OPTIONS = [
  '', 'CREATE', 'UPDATE', 'DELETE', 'LOGIN_SUCCESS', 'LOGIN_FAILED', 'REGISTER',
  'REGISTER_FAILED', 'TOKEN_REFRESH', 'TOKEN_REFRESH_FAILED', 'LOGOUT',
  'CHANGE_PASSWORD', 'UPDATE_PROFILE',
];

/** Harakat nomiga qarab badge rangi — muvaffaqiyatsiz/o'chirish amallari qizil. */
function actionBadgeClass(action: string): string {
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

export default function AuditLogsPage() {
  const [page, setPage] = useState(1);
  const [entity, setEntity] = useState('');
  const [entityId, setEntityId] = useState('');
  const [action, setAction] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const { data, isLoading, isError, refetch } = useAuditLogs({
    page,
    limit: 20,
    entity: entity || undefined,
    entity_id: entityId || undefined,
    action: action || undefined,
    from: from ? new Date(from).toISOString() : undefined,
    to: to ? new Date(`${to}T23:59:59.999Z`).toISOString() : undefined,
  });

  const rows = data?.data ?? [];
  const meta = data?.meta;

  usePageClamp(page, meta, setPage);

  return (
    <>
      <Breadcrumb items={[{ label: 'Bosh sahifa', to: '/' }, { label: 'Audit jurnali' }]} />

      <PageHeader
        title="Audit jurnali"
        subtitle={`Jami ${meta?.total ?? 0} ta yozuv — kim, qachon, qaysi amalni bajargani`}
      />

      <div className="flex flex-col gap-5">
        <TableToolbar
          filters={
            <div className="flex gap-3 items-end flex-wrap">
              <div className="w-[170px]">
                <Field label="Modul" htmlFor="audit-entity">
                  <Input
                    id="audit-entity"
                    placeholder="masalan: products"
                    value={entity}
                    onChange={(e) => { setEntity(e.target.value.trim()); setPage(1); }}
                  />
                </Field>
              </div>
              <div className="w-[130px]">
                <Field label="Yozuv ID" htmlFor="audit-entity-id">
                  <Input
                    id="audit-entity-id"
                    placeholder="masalan: 42"
                    value={entityId}
                    onChange={(e) => { setEntityId(e.target.value.trim()); setPage(1); }}
                  />
                </Field>
              </div>
              <div className="w-[190px]">
                <Field label="Harakat" htmlFor="audit-action">
                  <Select id="audit-action" value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }}>
                    {ACTION_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>{opt === '' ? 'Barcha harakatlar' : opt}</option>
                    ))}
                  </Select>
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
                <thead>
                  <tr>
                    <th>Vaqt</th>
                    <th>Foydalanuvchi</th>
                    <th>Harakat</th>
                    <th>Modul</th>
                    <th>So'rov</th>
                    <th>Holat</th>
                    <th>IP</th>
                    <th>O'zgarish</th>
                  </tr>
                </thead>
                <TableSkeleton rows={10} cols={8} />
              </Table>
            ) : rows.length === 0 ? (
              <EmptyState
                title="Yozuvlar topilmadi"
                description="Filtr shartlarini o'zgartirib ko'ring."
              />
            ) : (
              <>
                <Table>
                  <thead>
                    <tr>
                      <th>Vaqt</th>
                      <th>Foydalanuvchi</th>
                      <th>Harakat</th>
                      <th>Modul</th>
                      <th>So'rov</th>
                      <th>Holat</th>
                      <th>IP</th>
                      <th>O'zgarish</th>
                    </tr>
                  </thead>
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
                          ) : (
                            <span className="t-caption muted">—</span>
                          )}
                        </td>
                        <td><Badge className={actionBadgeClass(log.action)}>{log.action}</Badge></td>
                        <td>{`${log.entity}${log.entity_id ? ` #${log.entity_id}` : ''}`}</td>
                        <td className="whitespace-nowrap">
                          <Badge className={methodBadgeClass(log.method)}>{log.method}</Badge>{' '}
                          <span className="t-caption muted">{log.path}</span>
                        </td>
                        <td>{log.status_code}</td>
                        <td className="t-caption muted">{log.ip_address ?? '—'}</td>
                        <td><AuditChange log={log} /></td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
                {meta ? (
                  <Pagination
                    page={page}
                    totalPages={meta.totalPages}
                    total={meta.total}
                    limit={meta.limit}
                    onChange={setPage}
                    itemLabel="yozuv"
                  />
                ) : null}
              </>
            )}
          </TableWrap>
        )}
      </div>
    </>
  );
}
