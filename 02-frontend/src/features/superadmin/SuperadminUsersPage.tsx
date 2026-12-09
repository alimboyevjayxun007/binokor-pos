/**
 * B.3 (SA-PANEL-SPEC.md) — SA-03/SA-05: platforma darajasidagi
 * foydalanuvchilar ro'yxati, yaratish, rolni SUPERADMINga o'zgartirish
 * ogohlantirishi.
 *
 * ⚠️ OCHIQ BAND (hisobotda batafsil) — `GET /superadmin/users` (ro'yxat)
 * backendda HALI YO'Q (`superadmin.api.ts`dagi izohga qarang). Bu sahifa
 * TO'LIQ yozilgan, backend qo'shilgandan keyin ishlaydi; frontend testlari
 * `@/shared/lib/api` qatlamini mock qilgani uchun bundan mustaqil o'tadi.
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import {
  Avatar, Badge, Breadcrumb, Button, CellMain, Checkbox, Chip, ConfirmModal, EmptyState,
  ErrorBlock, Field, Input, Modal, PageHeader, Pagination, RowActions, Select, Table,
  TableSkeleton, TableToolbar, TableWrap, toast,
} from '@/shared/ui';
import { apiErrorMessage } from '@/shared/lib/api';
import { USER_ROLES, USER_ROLE_LABEL, type PlatformUser, type UserRole } from '@/shared/types/domain';
import { usePageClamp } from '@/shared/hooks';
import {
  useCreatePlatformUser, useDeletePlatformUser, usePlatformUsers, useUpdatePlatformUser,
  type CreatePlatformUserPayload,
} from './superadmin.api';

/** B.3 — bu YAGONA joy platformada, qayerda SUPERADMIN rolini filtrlash/tanlash MA'NOLI. */
const ALL_ROLES: UserRole[] = [...USER_ROLES, 'SUPERADMIN'];

const STORE_FILTER_UNASSIGNED = 'unassigned';

const EMPTY_FORM: CreatePlatformUserPayload & { is_active: boolean } = {
  full_name: '', email: '', phone: '', role: 'SOTUVCHI', password: '', is_active: true,
};

export default function SuperadminUsersPage() {
  const navigate = useNavigate();

  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<UserRole | ''>('');
  const [storeFilter, setStoreFilter] = useState<string>('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PlatformUser | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [roleWarningOpen, setRoleWarningOpen] = useState(false);

  const [deleting, setDeleting] = useState<PlatformUser | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => { setSearch(searchInput.trim()); setPage(1); }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const listParams = {
    page, limit: 10, search: search || undefined, role: roleFilter || undefined,
    unassigned: storeFilter === STORE_FILTER_UNASSIGNED ? true : undefined,
    storeId: storeFilter && storeFilter !== STORE_FILTER_UNASSIGNED ? Number(storeFilter) : undefined,
  };

  const { data, isLoading, isError, refetch } = usePlatformUsers(listParams);
  const rows = data?.data ?? [];
  const meta = data?.meta;
  usePageClamp(page, meta, setPage);

  const createMutation = useCreatePlatformUser();
  const updateMutation = useUpdatePlatformUser();
  const deleteMutation = useDeletePlatformUser();

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  }

  function openEdit(user: PlatformUser) {
    setEditing(user);
    setForm({
      full_name: user.full_name, email: user.email, phone: user.phone ?? '',
      role: user.role, password: '', is_active: user.is_active,
    });
    setModalOpen(true);
  }

  function closeModal() {
    setModalOpen(false);
    setEditing(null);
  }

  function doSubmit() {
    if (editing) {
      updateMutation.mutate({ id: editing.id, payload: form }, {
        onSuccess: () => { toast.success("O'zgarishlar saqlandi"); closeModal(); },
        onError: (err) => toast.error(apiErrorMessage(err)),
      });
      return;
    }
    createMutation.mutate(form, {
      onSuccess: () => { toast.success("Foydalanuvchi yaratildi"); closeModal(); },
      onError: (err) => toast.error(apiErrorMessage(err)),
    });
  }

  function handleSubmit() {
    // SA-07 — rol SUPERADMINga O'ZGARTIRILSA (tahrirlashda, yangidan
    // EMAS — yangi yaratishda bu allaqachon ANIQ tanlov), qo'shimcha
    // ogohlantirish kerak.
    if (editing && editing.role !== 'SUPERADMIN' && form.role === 'SUPERADMIN') {
      setRoleWarningOpen(true);
      return;
    }
    doSubmit();
  }

  const saving = createMutation.isPending || updateMutation.isPending;

  return (
    <>
      <Breadcrumb items={[{ label: 'Boshqaruv paneli', to: '/superadmin' }, { label: 'Foydalanuvchilar' }]} />

      <PageHeader
        title="Foydalanuvchilar"
        subtitle={`Jami ${meta?.total ?? 0} ta foydalanuvchi`}
        actions={
          <Button variant="primary" icon={<Plus size={18} />} onClick={openCreate}>
            Yangi foydalanuvchi
          </Button>
        }
      />

      <div className="flex flex-col gap-5">
        <TableToolbar
          filters={
            <>
              <div className="w-[190px]">
                <Select
                  value={roleFilter}
                  onChange={(e) => { setRoleFilter(e.target.value as UserRole | ''); setPage(1); }}
                  aria-label="Rol bo'yicha filtr"
                >
                  <option value="">Barcha rollar</option>
                  {ALL_ROLES.map((role) => <option key={role} value={role}>{USER_ROLE_LABEL[role]}</option>)}
                </Select>
              </div>
              <div className="w-[200px]">
                <Select
                  value={storeFilter}
                  onChange={(e) => { setStoreFilter(e.target.value); setPage(1); }}
                  aria-label="Do'kon bo'yicha filtr"
                >
                  <option value="">Barcha do'konlar</option>
                  <option value={STORE_FILTER_UNASSIGNED}>Biriktirilmagan</option>
                </Select>
              </div>
            </>
          }
        >
          <div className="relative w-[280px]">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--neutral-400)' }} />
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="F.I.Sh. yoki email"
              className="input--icon-left"
              aria-label="Foydalanuvchilarni qidirish"
            />
          </div>
        </TableToolbar>

        {isError ? (
          <ErrorBlock message="Foydalanuvchilar ro'yxatini yuklab bo'lmadi." onRetry={() => refetch()} />
        ) : (
          <TableWrap>
            {isLoading ? (
              <Table>
                <thead><tr><th>Foydalanuvchi</th><th>Rol</th><th>Do'kon(lar)</th><th>Holat</th><th></th></tr></thead>
                <TableSkeleton rows={10} cols={5} />
              </Table>
            ) : rows.length === 0 ? (
              <EmptyState
                title="Foydalanuvchilar topilmadi"
                action={<Button variant="primary" icon={<Plus size={18} />} onClick={openCreate}>Yangi foydalanuvchi</Button>}
              />
            ) : (
              <>
                <Table>
                  <thead><tr><th>Foydalanuvchi</th><th>Rol</th><th>Do'kon(lar)</th><th>Holat</th><th></th></tr></thead>
                  <tbody>
                    {rows.map((user) => (
                      <tr key={user.id}>
                        <td>
                          <button
                            type="button"
                            className="bg-transparent border-0 p-0 text-left cursor-pointer"
                            onClick={() => navigate(`/superadmin/users/${user.id}`)}
                          >
                            <CellMain media={<Avatar name={user.full_name} size="sm" />} title={user.full_name} subtitle={user.email} />
                          </button>
                        </td>
                        <td><Badge className={user.role === 'SUPERADMIN' ? 'badge--bekor' : 'badge--tasdiqlangan'}>{USER_ROLE_LABEL[user.role]}</Badge></td>
                        <td>
                          {!user.stores || user.stores.length === 0 ? (
                            <Badge className="badge--bekor">Biriktirilmagan</Badge>
                          ) : (
                            <div className="flex flex-wrap gap-1">
                              {user.stores.map((s) => <Chip key={s.id}>{s.name}</Chip>)}
                            </div>
                          )}
                        </td>
                        <td>{user.is_active ? <Badge className="badge--yetkazilgan">Faol</Badge> : <Badge className="badge--qisman">Kutmoqda</Badge>}</td>
                        <td>
                          <RowActions>
                            {!user.is_active ? (
                              <button
                                type="button" className="icon-btn" aria-label="Faollashtirish"
                                onClick={() => updateMutation.mutate({ id: user.id, payload: { is_active: true } }, {
                                  onError: (err) => toast.error(apiErrorMessage(err)),
                                })}
                              >
                                <CheckCircle2 size={16} />
                              </button>
                            ) : null}
                            <button type="button" className="icon-btn" aria-label="Tahrirlash" onClick={() => openEdit(user)}>
                              <Pencil size={16} />
                            </button>
                            <button type="button" className="icon-btn" aria-label="O'chirish" onClick={() => setDeleting(user)}>
                              <Trash2 size={16} />
                            </button>
                            <button type="button" className="icon-btn" aria-label="Do'konlar va ruxsatlar" onClick={() => navigate(`/superadmin/users/${user.id}`)}>
                              <ArrowRight size={16} />
                            </button>
                          </RowActions>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
                {meta ? <Pagination page={page} totalPages={meta.totalPages} total={meta.total} limit={meta.limit} onChange={setPage} itemLabel="foydalanuvchi" /> : null}
              </>
            )}
          </TableWrap>
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={closeModal}
        title={editing ? 'Foydalanuvchini tahrirlash' : "Yangi foydalanuvchi qo'shish"}
        footer={
          <>
            <button type="button" className="btn btn--secondary btn--md" onClick={closeModal}><span>Bekor qilish</span></button>
            <button type="button" className="btn btn--primary btn--md" onClick={handleSubmit} disabled={saving}><span>Saqlash</span></button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Field label="F.I.Sh." htmlFor="pu-name">
            <Input id="pu-name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Email" htmlFor="pu-email">
              <Input id="pu-email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </Field>
            <Field label="Telefon" htmlFor="pu-phone" optional>
              <Input id="pu-phone" value={form.phone ?? ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </Field>
          </div>
          <Field label="Rol" htmlFor="pu-role">
            <Select id="pu-role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value, store_id: undefined })}>
              {ALL_ROLES.map((role) => <option key={role} value={role}>{USER_ROLE_LABEL[role]}</option>)}
            </Select>
          </Field>
          {/* SA-03/SA-04 chekka holati — SUPERADMIN do'konga biriktirilmaydi
              (backend 400 beradi), shuning uchun bu blok UMUMAN render
              qilinmaydi, disable emas (imkonsiz tanlovni oldindan olib tashlash). */}
          {!editing && form.role !== 'SUPERADMIN' ? (
            <Field label="Boshlang'ich do'kon" htmlFor="pu-store" optional hint="Keyinroq ham biriktirish mumkin">
              <Input
                id="pu-store"
                type="number"
                value={form.store_id ?? ''}
                onChange={(e) => setForm({ ...form, store_id: e.target.value ? Number(e.target.value) : undefined })}
              />
            </Field>
          ) : null}
          {!editing ? (
            <Field label="Parol" htmlFor="pu-password">
              <Input id="pu-password" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            </Field>
          ) : null}
          <Checkbox label="Faol hisob" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
        </div>
      </Modal>

      <ConfirmModal
        open={roleWarningOpen}
        onClose={() => setRoleWarningOpen(false)}
        onConfirm={() => { setRoleWarningOpen(false); doSubmit(); }}
        title="Rolni SUPERADMINga o'zgartirish"
        description="Bu foydalanuvchi endi BARCHA do'konlardan OLIB TASHLANADI (SUPERADMIN do'konga biriktirilmaydi) va platforma darajasiga ko'tariladi. Davom etasizmi?"
        confirmLabel="Davom etish"
      />

      <ConfirmModal
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && deleteMutation.mutate(deleting.id, {
          onSuccess: () => setDeleting(null),
          onError: (err) => { toast.error(apiErrorMessage(err)); setDeleting(null); },
        })}
        title="Foydalanuvchini o'chirish"
        description={`"${deleting?.full_name}" foydalanuvchisini o'chirishni tasdiqlaysizmi?`}
        loading={deleteMutation.isPending}
      />
    </>
  );
}
