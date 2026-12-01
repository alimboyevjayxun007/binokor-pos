/**
 * B.4 (SA-PANEL-SPEC.md) — SA-04/PRM-02/06/07: do'kon biriktirish + granular
 * ruxsat boshqaruvi, bitta sahifada, `Tabs` bilan ikki bo'limga ajratilgan.
 *
 * ⚠️ OCHIQ BAND — sarlavha (F.I.Sh./email/rol) `GET /superadmin/users/:id`
 * orqali olinadi, bu endpoint backendda HALI YO'Q (`superadmin.api.ts`
 * boshidagi izoh). "Do'konlar" (SA-04) va "Ruxsatlar" (PRM-02/06/07)
 * tab'lari ESA ISHLAYDI — ular boshqa, mavjud endpointlarga tayanadi.
 */
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import axios from 'axios';
import { AlertTriangle, Plus, Trash2 } from 'lucide-react';
import {
  Avatar, Badge, Breadcrumb, Button, Card, CardHeader, ConfirmModal, EmptyState, ErrorBlock,
  Field, LoadingBlock, Modal, PageHeader, Select, Switch, Table, Tabs, TableWrap, toast,
} from '@/shared/ui';
import { apiErrorMessage } from '@/shared/lib/api';
import { formatDate } from '@/shared/lib/format';
import { USER_ROLE_LABEL } from '@/shared/types/domain';
import {
  isOverridablePermission, isSensitivePermission, PERMISSION_GROUP_ORDER, permissionGroupLabel,
} from './permission-groups';
import {
  useAssignUserToStore, usePermissionCatalog, usePlatformUser, useRemoveUserFromStore,
  useResetUserPermission, useSetUserPermission, useSuperadminStores, useUserPermissions,
  useUserStores,
} from './superadmin.api';

type TabValue = 'stores' | 'permissions';

export default function SuperadminUserDetailPage() {
  const { id } = useParams<{ id: string }>();
  const userId = Number(id);

  const [tab, setTab] = useState<TabValue>('stores');

  const userQuery = usePlatformUser(userId);

  if (userQuery.isLoading) {
    return (
      <>
        <Breadcrumb items={[{ label: 'Boshqaruv paneli', to: '/superadmin' }, { label: 'Foydalanuvchilar', to: '/superadmin/users' }, { label: '...' }]} />
        <LoadingBlock label="Foydalanuvchi yuklanmoqda..." />
      </>
    );
  }

  if (userQuery.isError || !userQuery.data) {
    const status = axios.isAxiosError(userQuery.error) ? userQuery.error.response?.status : undefined;
    return (
      <>
        <Breadcrumb items={[{ label: 'Boshqaruv paneli', to: '/superadmin' }, { label: 'Foydalanuvchilar', to: '/superadmin/users' }, { label: '...' }]} />
        {status === 404 ? (
          <EmptyState
            title="Foydalanuvchi topilmadi"
            action={<Link to="/superadmin/users"><Button variant="secondary">Ro'yxatga qaytish</Button></Link>}
          />
        ) : (
          <ErrorBlock message={apiErrorMessage(userQuery.error)} onRetry={() => userQuery.refetch()} />
        )}
      </>
    );
  }

  const user = userQuery.data;
  const isTargetSuperadmin = user.role === 'SUPERADMIN';

  return (
    <>
      <Breadcrumb items={[{ label: 'Boshqaruv paneli', to: '/superadmin' }, { label: 'Foydalanuvchilar', to: '/superadmin/users' }, { label: user.full_name }]} />

      <PageHeader
        title={
          <span className="flex items-center gap-3">
            <Avatar name={user.full_name} />
            {user.full_name}
          </span>
        }
        subtitle={`${user.email} · ${USER_ROLE_LABEL[user.role]}`}
      />

      {isTargetSuperadmin ? (
        <Card>
          <div className="p-5">
            <p className="t-body">
              SUPERADMIN roli do'konlarga biriktirilmaydi va granular ruxsatlarga
              muhtoj emas (u barcha SA amallariga standart kiradi).
            </p>
          </div>
        </Card>
      ) : (
        <div className="flex flex-col gap-5">
          <Tabs
            items={[{ value: 'stores', label: "Do'konlar" }, { value: 'permissions', label: 'Ruxsatlar' }]}
            value={tab}
            onChange={setTab}
          />
          {tab === 'stores' ? <StoresTab userId={userId} /> : <PermissionsTab userId={userId} />}
        </div>
      )}
    </>
  );
}

/* ===== B.4.1 — "Do'konlar" tab (SA-04) ===== */

function StoresTab({ userId }: { userId: number }) {
  const [assignOpen, setAssignOpen] = useState(false);
  const [selectedStoreId, setSelectedStoreId] = useState<number | ''>('');
  const [removing, setRemoving] = useState<{ id: number; name: string } | null>(null);

  const storesQuery = useUserStores(userId);
  const allStoresQuery = useSuperadminStores({ page: 1, limit: 200 });
  const assignMutation = useAssignUserToStore();
  const removeMutation = useRemoveUserFromStore();

  const assignedRows = storesQuery.data ?? [];
  const assignedIds = new Set(assignedRows.map((s) => s.id));
  const assignableStores = (allStoresQuery.data?.data ?? []).filter((s) => !assignedIds.has(s.id));

  function submitAssign() {
    if (!selectedStoreId) return;
    assignMutation.mutate({ userId, storeId: Number(selectedStoreId) }, {
      onSuccess: () => { toast.success("Do'konga biriktirildi"); setAssignOpen(false); setSelectedStoreId(''); },
      onError: (err) => toast.error(apiErrorMessage(err)),
    });
  }

  function confirmRemove() {
    if (!removing) return;
    removeMutation.mutate({ userId, storeId: removing.id }, {
      onSuccess: () => { toast.success('Biriktirish olib tashlandi'); setRemoving(null); },
      onError: (err) => toast.error(apiErrorMessage(err)),
    });
  }

  if (storesQuery.isLoading) return <LoadingBlock label="Do'konlar yuklanmoqda..." />;

  return (
    <Card>
      <CardHeader
        title="Biriktirilgan do'konlar"
        action={
          <Button variant="secondary" icon={<Plus size={16} />} onClick={() => setAssignOpen(true)}>
            Do'konga biriktirish
          </Button>
        }
      />
      {assignedRows.length === 0 ? (
        <EmptyState
          title="Hech qanday do'konga biriktirilmagan"
          description="Bu foydalanuvchi hozir login qila olmaydi — kamida bitta do'konga biriktirish kerak."
          icon={<AlertTriangle size={24} />}
        />
      ) : (
        <TableWrap>
          <Table>
            <thead><tr><th>Do'kon nomi</th><th>Biriktirilgan sana</th><th></th></tr></thead>
            <tbody>
              {assignedRows.map((s) => (
                <tr key={s.id}>
                  <td>{s.name}</td>
                  <td>{formatDate(s.assigned_at)}</td>
                  <td>
                    <button type="button" className="icon-btn" aria-label="Olib tashlash" onClick={() => setRemoving({ id: s.id, name: s.name })}>
                      <Trash2 size={16} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </TableWrap>
      )}

      <Modal
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        title="Do'konga biriktirish"
        footer={
          <>
            <button type="button" className="btn btn--secondary btn--md" onClick={() => setAssignOpen(false)}><span>Bekor qilish</span></button>
            <button type="button" className="btn btn--primary btn--md" onClick={submitAssign} disabled={assignMutation.isPending || !selectedStoreId}><span>Biriktirish</span></button>
          </>
        }
      >
        <Field label="Do'kon" htmlFor="assign-store">
          <Select id="assign-store" value={selectedStoreId} onChange={(e) => setSelectedStoreId(e.target.value ? Number(e.target.value) : '')}>
            <option value="">Tanlang</option>
            {assignableStores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </Field>
      </Modal>

      <ConfirmModal
        open={!!removing}
        onClose={() => setRemoving(null)}
        onConfirm={confirmRemove}
        title="Olib tashlash"
        description={`Bu foydalanuvchi endi "${removing?.name}" do'koniga kira olmaydi. Agar bu uning YAGONA do'koni bo'lsa, u umuman tizimga kira olmay qoladi.`}
        confirmLabel="Olib tashlash"
        loading={removeMutation.isPending}
      />
    </Card>
  );
}

/* ===== B.4.2 — "Ruxsatlar" tab (PRM-02) ===== */

type PermissionStatus = 'role' | 'granted' | 'denied' | 'default';

function PermissionsTab({ userId }: { userId: number }) {
  const storesQuery = useUserStores(userId);
  const assignedStores = storesQuery.data ?? [];
  // Render paytida HISOBLANADI (effekt EMAS) — foydalanuvchi ANIQ tanlov
  // qilmagan bo'lsa, birinchi biriktirilgan do'kon standart sifatida
  // ishlatiladi. Bu "derive during render" naqshi `useEffect(() =>
  // setState(...))` dan ko'proq to'g'ri: oldingi versiyada effekt HAR
  // render qayta ishga tushardi (`assignedStores` — `storesQuery.data ??
  // []` orqali har safar YANGI massiv), bu keraksiz qo'shimcha render
  // siklini keltirib chiqarardi (oxlint `set-state-in-effect`/
  // `exhaustive-deps` buni aniqladi).
  const [manualStoreId, setManualStoreId] = useState<number | ''>('');
  const selectedStoreId: number | '' = manualStoreId !== '' ? manualStoreId : (assignedStores[0]?.id ?? '');
  const [pendingSensitive, setPendingSensitive] = useState<{ code: string; description: string } | null>(null);

  const catalogQuery = usePermissionCatalog();
  const permsQuery = useUserPermissions(userId, selectedStoreId !== '');
  const setMutation = useSetUserPermission(userId);
  const resetMutation = useResetUserPermission(userId);

  if (storesQuery.isLoading) return <LoadingBlock label="Yuklanmoqda..." />;

  // C.1 (B.4.2) — do'kon biriktirilmagan bo'lsa, ruxsat jadvali UMUMAN
  // RENDER QILINMAYDI (PRM-07ning 400 xatosini oldindan oldini oladi).
  if (assignedStores.length === 0) {
    return (
      <Card>
        <EmptyState
          title="Avval do'konga biriktiring"
          description="Ruxsatlar har doim bitta do'kon doirasida beriladi."
          icon={<AlertTriangle size={24} />}
        />
      </Card>
    );
  }

  const roleCodes = new Set(permsQuery.data?.role_permissions ?? []);
  const overrides = (permsQuery.data?.overrides ?? []).filter((o) => o.store_id === selectedStoreId);
  const overrideByCode = new Map(overrides.map((o) => [o.permission_code, o]));

  function statusOf(code: string): { status: PermissionStatus; isOn: boolean } {
    const override = overrideByCode.get(code);
    if (override) return { status: override.granted ? 'granted' : 'denied', isOn: override.granted };
    if (roleCodes.has(code)) return { status: 'role', isOn: true };
    return { status: 'default', isOn: false };
  }

  function performToggle(code: string, current: { status: PermissionStatus; isOn: boolean }) {
    if (!selectedStoreId) return;
    if (current.status === 'granted' || current.status === 'denied') {
      resetMutation.mutate({ code, storeId: selectedStoreId }, { onError: (err) => toast.error(apiErrorMessage(err)) });
      return;
    }
    const granted = !current.isOn;
    setMutation.mutate({ permission_code: code, granted, store_id: selectedStoreId }, {
      onError: (err) => toast.error(apiErrorMessage(err)),
    });
  }

  function handleToggle(code: string, description: string) {
    const current = statusOf(code);
    const turningOn = !current.isOn;
    if (turningOn && isSensitivePermission(code)) {
      setPendingSensitive({ code, description });
      return;
    }
    performToggle(code, current);
  }

  const catalog = catalogQuery.data ?? [];
  const sensitiveItems = catalog.filter((p) => isSensitivePermission(p.code));
  const groups = new Map<string, typeof catalog>();
  for (const perm of catalog) {
    if (isSensitivePermission(perm.code)) continue;
    const label = permissionGroupLabel(perm.code);
    groups.set(label, [...(groups.get(label) ?? []), perm]);
  }

  return (
    <div className="flex flex-col gap-5">
      <Card>
        <div className="p-4 max-w-[320px]">
          <Field label="Do'kon" htmlFor="perm-store">
            <Select
              id="perm-store"
              value={selectedStoreId}
              onChange={(e) => setManualStoreId(e.target.value ? Number(e.target.value) : '')}
            >
              {assignedStores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </Field>
        </div>
      </Card>

      {permsQuery.isLoading ? (
        <LoadingBlock label="Ruxsatlar yuklanmoqda..." />
      ) : (
        <>
          {sensitiveItems.length > 0 ? (
            // B.4.2 — "Xavfli ruxsatlar" boshqalardan VIZUAL ajratiladi
            // (yengil qizil border) — `Card` komponenti `style` qabul
            // qilmaydi, shuning uchun uning asosidagi `.card` klassi
            // to'g'ridan-to'g'ri qo'lda qo'llaniladi.
            <section className="card" style={{ borderColor: 'var(--danger-500)' }}>
              <CardHeader title={<span className="flex items-center gap-2"><AlertTriangle size={16} style={{ color: 'var(--danger-500)' }} />Xavfli ruxsatlar</span>} />
              <PermissionRows items={sensitiveItems} statusOf={statusOf} onToggle={handleToggle} />
            </section>
          ) : null}

          {PERMISSION_GROUP_ORDER.filter((g) => groups.has(g)).map((group) => (
            <Card key={group}>
              <CardHeader title={group} />
              <PermissionRows items={groups.get(group)!} statusOf={statusOf} onToggle={handleToggle} />
            </Card>
          ))}
        </>
      )}

      <ConfirmModal
        open={!!pendingSensitive}
        onClose={() => setPendingSensitive(null)}
        onConfirm={() => {
          if (!pendingSensitive) return;
          performToggle(pendingSensitive.code, statusOf(pendingSensitive.code));
          setPendingSensitive(null);
        }}
        title="Nozik ruxsat"
        description={`Bu — nozik ruxsat. Foydalanuvchiga "${pendingSensitive?.description}" ni berishni tasdiqlaysizmi?`}
        confirmLabel="Berish"
      />
    </div>
  );
}

const STATUS_BADGE: Record<PermissionStatus, { label: string; cls: string } | null> = {
  role: { label: 'Roldan', cls: 'badge--yetkazilgan' },
  granted: { label: "Qo'lda berilgan", cls: 'badge--tasdiqlangan' },
  denied: { label: "Qo'lda taqiqlangan", cls: 'badge--bekor' },
  default: null,
};

function PermissionRows({
  items, statusOf, onToggle,
}: {
  items: { code: string; description: string }[];
  statusOf: (code: string) => { status: PermissionStatus; isOn: boolean };
  onToggle: (code: string, description: string) => void;
}) {
  return (
    <TableWrap>
      <Table>
        <thead><tr><th>Ruxsat</th><th>Holat</th><th>Amal</th></tr></thead>
        <tbody>
          {items.map((perm) => {
            const { status, isOn } = statusOf(perm.code);
            const badge = STATUS_BADGE[status];
            return (
              <tr key={perm.code} style={status === 'denied' ? { background: 'var(--danger-50)' } : undefined}>
                <td>
                  <div className="flex flex-col">
                    <span>{perm.description}</span>
                    <span className="t-caption muted">{perm.code}</span>
                  </div>
                </td>
                <td>{badge ? <Badge className={badge.cls}>{badge.label}</Badge> : <span className="t-caption muted">—</span>}</td>
                <td>
                  {isOverridablePermission(perm.code) ? (
                    <Switch
                      checked={isOn}
                      onChange={() => onToggle(perm.code, perm.description)}
                      aria-label={perm.description}
                    />
                  ) : (
                    <span className="t-caption muted">O'zgartirib bo'lmaydi</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </Table>
    </TableWrap>
  );
}
