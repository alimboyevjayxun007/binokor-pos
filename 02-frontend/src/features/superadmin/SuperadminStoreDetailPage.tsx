/**
 * B.2 (SA-PANEL-SPEC.md) — SA-02: do'kon tafsiloti + biriktirilgan
 * xodimlar. `SupplierDetailPage.tsx`dagi 2-ustunli (`grid-cols-[1fr_320px]`)
 * joylashuv va bo'sh/yuklanish/xato naqshi bilan BIR XIL.
 *
 * ⚠️ Spetsifikatsiyadan CHETLASHISH (hisobotda asoslangan): B.2 "Omborlar/
 * Mahsulotlar/Sotuvlar soni" uchta `StatBox` so'ragan, lekin backend
 * `StoreDetail` (`superadmin-stores.service.ts`) FAQAT `employee_count`/
 * `active_warehouse_count`/`last_sale_at` qaytaradi — mahsulot/sotuv SONI
 * UMUMAN YO'Q (va SA-09 bo'yicha bu yerdan `/products`/`/orders`ga
 * to'g'ridan-to'g'ri so'rov yuborish MUMKIN EMAS — SuperadminLayout
 * strukturaviy ravishda bunday chaqiruvlarni bilmaydi). Shuning uchun
 * mavjud UCHTA maydon ko'rsatiladi: Xodimlar, Faol omborlar, Oxirgi sotuv
 * sanasi — moliyaviy/mijoz PII YO'Q (SA-09/O'RQ-547 cheklovi saqlanadi).
 */
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Plus, Trash2 } from 'lucide-react';
import axios from 'axios';
import {
  Badge, Breadcrumb, Button, Card, CardHeader, ConfirmModal, EmptyState, ErrorBlock, Field,
  LoadingBlock, Modal, PageHeader, Select, StatBox, Table, TableWrap, toast,
} from '@/shared/ui';
import { apiErrorMessage } from '@/shared/lib/api';
import { formatDate } from '@/shared/lib/format';
import { USER_ROLE_LABEL } from '@/shared/types/domain';
import { useAuth } from '@/features/auth/auth.store';
import { can } from '@/features/auth/permissions';
import { StoreSubscriptionSection } from './StoreSubscriptionSection';
import {
  useAssignUserToStore, usePlatformUsers, useRemoveUserFromStore, useSuperadminStore,
} from './superadmin.api';

export default function SuperadminStoreDetailPage() {
  const { id } = useParams<{ id: string }>();
  const storeId = Number(id);
  const canManageSubscription = can(useAuth((s) => s.user), 'platform.subscriptions.manage');

  const [assignOpen, setAssignOpen] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState<number | ''>('');
  const [removing, setRemoving] = useState<{ id: number; full_name: string } | null>(null);

  const storeQuery = useSuperadminStore(storeId);

  // SA-04 — "hali biriktirilmagan" foydalanuvchilar ro'yxati. Chekka
  // holat (B.2): `role==='SUPERADMIN'` bo'lgan foydalanuvchi OLDINDAN
  // filtrlanadi — backend 400 qaytaradi, lekin buni ko'rsatish o'rniga
  // imkonsiz tanlovning o'zi ro'yxatdan OLIB TASHLANADI.
  const usersQuery = usePlatformUsers({ page: 1, limit: 100 });
  const assignedIds = new Set((storeQuery.data?.staff ?? []).map((s) => s.id));
  const assignableUsers = (usersQuery.data?.data ?? []).filter(
    (u) => u.role !== 'SUPERADMIN' && !assignedIds.has(u.id),
  );

  const assignMutation = useAssignUserToStore();
  const removeMutation = useRemoveUserFromStore();

  if (storeQuery.isLoading) {
    return (
      <>
        <Breadcrumb items={[{ label: 'Boshqaruv paneli', to: '/superadmin' }, { label: "Do'konlar", to: '/superadmin/stores' }, { label: '...' }]} />
        <LoadingBlock label="Do'kon yuklanmoqda..." />
      </>
    );
  }

  if (storeQuery.isError || !storeQuery.data) {
    const status = axios.isAxiosError(storeQuery.error) ? storeQuery.error.response?.status : undefined;
    return (
      <>
        <Breadcrumb items={[{ label: 'Boshqaruv paneli', to: '/superadmin' }, { label: "Do'konlar", to: '/superadmin/stores' }, { label: '...' }]} />
        {status === 404 ? (
          <EmptyState
            title="Do'kon topilmadi"
            description="Bu do'kon mavjud emas yoki o'chirilgan."
            action={<Link to="/superadmin/stores"><Button variant="secondary">Ro'yxatga qaytish</Button></Link>}
          />
        ) : (
          <ErrorBlock message={apiErrorMessage(storeQuery.error)} onRetry={() => storeQuery.refetch()} />
        )}
      </>
    );
  }

  const store = storeQuery.data;

  function submitAssign() {
    if (!selectedUserId) return;
    assignMutation.mutate({ userId: Number(selectedUserId), storeId }, {
      onSuccess: () => {
        toast.success('Xodim biriktirildi');
        setAssignOpen(false);
        setSelectedUserId('');
      },
      onError: (err) => toast.error(apiErrorMessage(err)),
    });
  }

  function confirmRemove() {
    if (!removing) return;
    removeMutation.mutate({ userId: removing.id, storeId }, {
      onSuccess: () => {
        toast.success('Biriktirish olib tashlandi');
        setRemoving(null);
      },
      onError: (err) => toast.error(apiErrorMessage(err)),
    });
  }

  return (
    <>
      <Breadcrumb items={[{ label: 'Boshqaruv paneli', to: '/superadmin' }, { label: "Do'konlar", to: '/superadmin/stores' }, { label: store.name }]} />

      <PageHeader title={store.name} subtitle={store.legal_name ?? '—'} />

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-5">
        <div className="flex flex-col gap-5">
          <Card>
            <CardHeader
              title="Xodimlar"
              action={
                <Button variant="secondary" icon={<Plus size={16} />} onClick={() => setAssignOpen(true)}>
                  Xodim biriktirish
                </Button>
              }
            />
            {store.staff.length === 0 ? (
              <EmptyState title="Xodim yo'q" description="Bu do'konga hali hech kim biriktirilmagan." />
            ) : (
              <TableWrap>
                <Table>
                  <thead>
                    <tr><th>F.I.Sh.</th><th>Rol</th><th>Biriktirilgan sana</th><th></th></tr>
                  </thead>
                  <tbody>
                    {store.staff.map((member) => (
                      <tr key={member.id}>
                        <td>{member.full_name}</td>
                        <td><Badge className="badge--tasdiqlangan">{USER_ROLE_LABEL[member.role]}</Badge></td>
                        <td>{formatDate(member.assigned_at)}</td>
                        <td>
                          <button
                            type="button"
                            className="icon-btn"
                            aria-label="Olib tashlash"
                            onClick={() => setRemoving({ id: member.id, full_name: member.full_name })}
                          >
                            <Trash2 size={16} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </TableWrap>
            )}
          </Card>

          {canManageSubscription ? <StoreSubscriptionSection storeId={storeId} /> : null}
        </div>

        <div className="flex flex-col gap-5">
          <Card>
            <CardHeader title="Do'kon ma'lumotlari" />
            <div className="flex flex-col gap-3 p-4">
              <div className="flex items-center justify-between">
                <span className="t-small muted">STIR</span>
                <span className="t-small">{store.inn ?? '—'}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="t-small muted">Manzil</span>
                <span className="t-small">{store.address ?? '—'}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="t-small muted">Telefon</span>
                <span className="t-small">{store.phone ?? '—'}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="t-small muted">Holat</span>
                {store.is_active ? <Badge className="badge--yetkazilgan">Faol</Badge> : <Badge className="badge--bekor">Bloklangan</Badge>}
              </div>
              <div className="flex items-center justify-between">
                <span className="t-small muted">Yaratilgan</span>
                <span className="t-small">{formatDate(store.created_at)}</span>
              </div>
            </div>
          </Card>

          {/* SA-09/O'RQ-547 (B.2) — bu blok FAQAT butun sonlar (COUNT), hech
              qanday mijoz/pul ma'lumoti YO'Q. `role="group"` — testda
              "Do'kon ma'lumotlari" kartasidagi (o'z STIR/telefoni, bu
              PII emas) matndan ANIQ ajratish uchun. */}
          <div className="flex flex-col gap-3" role="group" aria-label="Ko'rsatkichlar">
            <StatBox label="Xodimlar" value={store.employee_count ?? 0} />
            <StatBox label="Faol omborlar" value={store.active_warehouse_count ?? 0} />
            <StatBox
              label="Oxirgi sotuv"
              value={0}
              kind="number"
              hint={store.last_sale_at ? formatDate(store.last_sale_at) : 'Hali sotuv bo\'lmagan'}
            />
          </div>
        </div>
      </div>

      <Modal
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        title="Xodim biriktirish"
        footer={
          <>
            <button type="button" className="btn btn--secondary btn--md" onClick={() => setAssignOpen(false)}><span>Bekor qilish</span></button>
            <button type="button" className="btn btn--primary btn--md" onClick={submitAssign} disabled={assignMutation.isPending || !selectedUserId}><span>Biriktirish</span></button>
          </>
        }
      >
        <Field label="Foydalanuvchi" htmlFor="assign-user">
          <Select
            id="assign-user"
            value={selectedUserId}
            onChange={(e) => setSelectedUserId(e.target.value ? Number(e.target.value) : '')}
          >
            <option value="">Tanlang</option>
            {assignableUsers.map((u) => (
              <option key={u.id} value={u.id}>{u.full_name} ({u.email})</option>
            ))}
          </Select>
        </Field>
      </Modal>

      <ConfirmModal
        open={!!removing}
        onClose={() => setRemoving(null)}
        onConfirm={confirmRemove}
        title="Olib tashlash"
        description={`"${removing?.full_name}" endi bu do'konga kira olmaydi. Agar bu uning YAGONA do'koni bo'lsa, u umuman tizimga kira olmay qoladi.`}
        confirmLabel="Olib tashlash"
        loading={removeMutation.isPending}
      />
    </>
  );
}
