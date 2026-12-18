import { useEffect, useMemo, useState } from 'react';
import { usePageClamp } from '@/shared/hooks';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import {
  Avatar, Badge, Breadcrumb, Button, CellMain, Checkbox, ConfirmModal, EmptyState,
  ErrorBlock, Field, Input, Modal, PageHeader, Pagination, RowActions, Select, Table,
  TableSkeleton, TableToolbar, TableWrap, toast,
} from '@/shared/ui';
import { apiErrorMessage, deleteItem, getList, patchItem, postItem } from '@/shared/lib/api';
import type { ListParams } from '@/shared/lib/api';
import { formatDate, formatPhone } from '@/shared/lib/format';
import { qk } from '@/shared/lib/queryKeys';
import { USER_ROLES, USER_ROLE_LABEL, type User, type UserRole } from '@/shared/types/domain';
import { isAdmin, useAuth } from '@/features/auth/auth.store';

/** Mirrors the backend: the roles a non-ADMIN holder of `users.manage` may manage. */
const STAFF_ROLES: readonly UserRole[] = ['OMBORCHI', 'SOTUVCHI'];

const PHONE_REGEX = /^\+998\d{9}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const ROLE_BADGE: Record<UserRole, string> = {
  ADMIN: 'badge--bekor',
  MENEJER: 'badge--tasdiqlangan',
  OMBORCHI: 'badge--qisman',
  SOTUVCHI: 'badge--yetkazilgan',
  // A.4 (ACCEPTANCE-2.md) — bu sahifa `GET /users`dan keladi, u esa HAR
  // DOIM `user_stores` orqali joriy do'konga filtrlaydi — SUPERADMIN
  // (nolta `user_stores` qatori bilan) bu ro'yxatda HECH QACHON ko'rinmaydi.
  // Shunga qaramay `UserRole` TIPI endi uni o'z ichiga oladi — `Record`
  // to'liq bo'lishi uchun, amalda ishlatilmaydigan qiymat.
  SUPERADMIN: 'badge--bekor',
};

/**
 * SEC-01 amaliy qism (ACCEPTANCE.md): prod rejimida yangi ro'yxatdan o'tgan
 * xodim `is_active=false` bilan yaratiladi va ADMIN tasdiqlashini kutadi.
 * Holat filtri shu hisoblarni ADMIN uchun ko'zga tashlanadigan qiladi —
 * aks holda faqat API ni qo'lda chaqirganda ko'rinardi.
 */
const STATUS_FILTERS = [
  { value: '', label: 'Hammasi' },
  { value: 'true', label: 'Faol' },
  { value: 'false', label: 'Kutayotgan (nofaol)' },
] as const;
type StatusFilter = (typeof STATUS_FILTERS)[number]['value'];

function buildUserSchema(isCreate: boolean) {
  return z
    .object({
      full_name: z.string().trim().min(3, "F.I.Sh. kamida 3 ta belgidan iborat bo'lishi kerak"),
      email: z.string().refine((v) => EMAIL_REGEX.test(v), { message: "Email noto'g'ri formatda" }),
      phone: z.string().refine((v) => v === '' || PHONE_REGEX.test(v), {
        message: "Telefon +998XXXXXXXXX ko'rinishida bo'lishi kerak",
      }),
      role: z.enum(USER_ROLES),
      is_active: z.boolean(),
      password: z.string(),
    })
    .superRefine((data, ctx) => {
      // Same rule as the backend `CreateUserDto`: 8+ characters with a letter and a digit.
      if (isCreate && (data.password.length < 8 || !/(?=.*[A-Za-z])(?=.*\d)/.test(data.password))) {
        ctx.addIssue({
          code: 'custom', path: ['password'],
          message: "Parol kamida 8 ta belgi, harf va raqamdan iborat bo'lishi kerak",
        });
      }
    });
}

type UserFormValues = z.infer<ReturnType<typeof buildUserSchema>>;

const EMPTY_FORM: UserFormValues = {
  full_name: '', email: '', phone: '', role: 'SOTUVCHI', is_active: true, password: '',
};

export default function UsersPage() {
  const queryClient = useQueryClient();
  // Role checks kept on purpose: even with `users.manage`, a non-ADMIN may manage
  // only warehouse and sales accounts, and may not change their own role.
  const actor = useAuth((s) => s.user);
  const actorIsAdmin = isAdmin(actor);
  const assignableRoles = USER_ROLES.filter((role) => actorIsAdmin || STAFF_ROLES.includes(role));

  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<UserRole | ''>('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [deleting, setDeleting] = useState<User | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const listParams: ListParams = {
    page, limit: 10, search: search || undefined, role: roleFilter || undefined,
    isActive: statusFilter === '' ? undefined : statusFilter,
  };

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: qk.users.list(listParams),
    queryFn: () => getList<User>('/users', listParams),
  });

  // Sahifa yuqorisidagi ogohlantirish uchun — joriy filtrlardan mustaqil,
  // tizimdagi BARCHA kutayotgan hisoblar soni (limit:1, faqat meta.total kerak).
  const { data: pendingData } = useQuery({
    queryKey: qk.users.list({ page: 1, limit: 1, isActive: 'false' }),
    queryFn: () => getList<User>('/users', { page: 1, limit: 1, isActive: 'false' }),
  });
  const pendingCount = pendingData?.meta.total ?? 0;

  // UX-FIX (2026-11-14) — "N tasi faol" ilgari FAQAT joriy sahifadagi 10
  // qatordan (`rows.filter(...)`) hisoblanardi, lekin yonidagi "Jami N ta
  // foydalanuvchi" `meta.total` — GLOBAL son edi. Natijada masalan "Jami 64
  // ta foydalanuvchi · 10 tasi faol" ko'rsatilardi, garchi bazada 63/64
  // faol bo'lsa ham — ADMIN ni chalg'itardi. Endi `pendingCount` bilan BIR
  // XIL naqsh: alohida `isActive:'true'`, `limit:1` so'rovi, `meta.total`
  // dan global son olinadi.
  const { data: activeData } = useQuery({
    queryKey: qk.users.list({ page: 1, limit: 1, isActive: 'true' }),
    queryFn: () => getList<User>('/users', { page: 1, limit: 1, isActive: 'true' }),
  });
  const faolSoni = activeData?.meta.total ?? 0;

  const rows = data?.data ?? [];
  const meta = data?.meta;

  usePageClamp(page, meta, setPage);

  const schema = useMemo(() => buildUserSchema(!editing), [editing]);
  const form = useForm<UserFormValues>({ resolver: zodResolver(schema), defaultValues: EMPTY_FORM });

  function openCreate() {
    setEditing(null);
    form.reset(EMPTY_FORM);
    setModalOpen(true);
  }

  function openEdit(user: User) {
    setEditing(user);
    form.reset({
      full_name: user.full_name,
      email: user.email,
      phone: user.phone ?? '',
      // A.4 — bu sahifaning ro'yxati (`GET /users`) SUPERADMINni HECH
      // QACHON qaytarmaydi (yuqoridagi `ROLE_BADGE` izohiga qarang), lekin
      // `UserRole` TIPI endi uni ham qamraydi — forma esa ATAYLAB faqat
      // `USER_ROLES` (4 tayinlanadigan rol) bilan ishlaydi (dropdown ham
      // shu 4tasini ko'rsatadi, `assignable-roles.ts` bilan BIR XIL qoida).
      role: user.role as (typeof USER_ROLES)[number],
      is_active: user.is_active,
      password: '',
    });
    setModalOpen(true);
  }

  function closeModal() {
    setModalOpen(false);
    setEditing(null);
  }

  const invalidate = () => queryClient.invalidateQueries({ queryKey: qk.users.all() });

  const createMutation = useMutation({
    mutationFn: (payload: UserFormValues) =>
      postItem<User>('/users', {
        full_name: payload.full_name,
        email: payload.email,
        password: payload.password,
        phone: payload.phone || null,
        role: payload.role,
        is_active: payload.is_active,
      }),
    onSuccess: () => {
      invalidate();
      toast.success("Foydalanuvchi qo'shildi");
      closeModal();
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  const updateMutation = useMutation({
    mutationFn: (payload: UserFormValues) =>
      patchItem<User>(`/users/${editing?.id}`, {
        full_name: payload.full_name,
        email: payload.email,
        phone: payload.phone || null,
        role: payload.role,
        is_active: payload.is_active,
      }),
    onSuccess: () => {
      invalidate();
      toast.success("O'zgarishlar saqlandi");
      closeModal();
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => deleteItem(`/users/${id}`),
    onSuccess: () => {
      invalidate();
      toast.success("Foydalanuvchi o'chirildi");
      setDeleting(null);
    },
    onError: (err) => {
      toast.error(apiErrorMessage(err));
      setDeleting(null);
    },
  });

  // SEC-01 amaliy qism: ADMIN kutayotgan hisobni bir bosishda faollashtiradi
  // — mavjud `PATCH /users/:id {is_active:true}` endpointi orqali, modal
  // ochmasdan (faqat shu bitta maydon o'zgaradi).
  const activateMutation = useMutation({
    mutationFn: (id: number) => patchItem<User>(`/users/${id}`, { is_active: true }),
    onSuccess: () => {
      invalidate();
      toast.success('Hisob faollashtirildi');
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  const onSubmit = form.handleSubmit((values) => {
    if (editing) updateMutation.mutate(values);
    else createMutation.mutate(values);
  });

  const saving = createMutation.isPending || updateMutation.isPending;

  return (
    <>
      <Breadcrumb items={[{ label: 'Bosh sahifa', to: '/' }, { label: 'Foydalanuvchilar' }]} />

      <PageHeader
        title="Foydalanuvchilar"
        subtitle={`Jami ${meta?.total ?? 0} ta foydalanuvchi · ${faolSoni} tasi faol`}
        actions={
          <Button variant="primary" icon={<Plus size={18} />} onClick={openCreate}>
            Yangi foydalanuvchi
          </Button>
        }
      />

      {pendingCount > 0 ? (
        <div
          className="flex items-center gap-3 rounded-lg px-4 py-3"
          style={{ background: 'var(--warning-50)', border: '1px solid var(--accent-600)' }}
          role="status"
        >
          <Clock size={18} style={{ color: 'var(--accent-700)', flexShrink: 0 }} />
          <span className="flex-1">
            <strong>{pendingCount}</strong> ta hisob tasdiqlashni kutmoqda — yangi ro'yxatdan o'tgan xodimlar
            tizimga kira olmaydi, administrator faollashtirishi kerak.
          </span>
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            onClick={() => { setStatusFilter('false'); setPage(1); }}
          >
            <span>Kutayotganlarni ko'rish</span>
          </button>
        </div>
      ) : null}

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
                  {USER_ROLES.map((role) => <option key={role} value={role}>{USER_ROLE_LABEL[role]}</option>)}
                </Select>
              </div>
              <div className="w-[200px]">
                <Select
                  value={statusFilter}
                  onChange={(e) => { setStatusFilter(e.target.value as StatusFilter); setPage(1); }}
                  aria-label="Holat bo'yicha filtr"
                >
                  {STATUS_FILTERS.map((opt) => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                </Select>
              </div>
            </>
          }
        >
          <div className="relative w-[280px]">
            <Search
              size={16}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
              style={{ color: 'var(--neutral-400)' }}
            />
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
                <thead>
                  <tr>
                    <th>Foydalanuvchi</th>
                    <th>Rol</th>
                    <th>Telefon</th>
                    <th>Holat</th>
                    <th>Ro'yxatdan o'tgan</th>
                    <th></th>
                  </tr>
                </thead>
                <TableSkeleton rows={10} cols={6} />
              </Table>
            ) : rows.length === 0 ? (
              <EmptyState
                title="Foydalanuvchilar topilmadi"
                description="Filtr shartlarini o'zgartirib ko'ring yoki yangi foydalanuvchi qo'shing."
                action={
                  <Button variant="primary" icon={<Plus size={18} />} onClick={openCreate}>
                    Yangi foydalanuvchi
                  </Button>
                }
              />
            ) : (
              <>
                <Table>
                  <thead>
                    <tr>
                      <th>Foydalanuvchi</th>
                      <th>Rol</th>
                      <th>Telefon</th>
                      <th>Holat</th>
                      <th>Ro'yxatdan o'tgan</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((user) => (
                      <tr key={user.id}>
                        <td>
                          <CellMain
                            media={<Avatar name={user.full_name} size="sm" />}
                            title={user.full_name}
                            subtitle={user.email}
                          />
                        </td>
                        <td><Badge className={ROLE_BADGE[user.role]}>{USER_ROLE_LABEL[user.role]}</Badge></td>
                        <td>{formatPhone(user.phone)}</td>
                        <td>
                          {user.is_active ? (
                            <Badge className="badge--yetkazilgan">Faol</Badge>
                          ) : (
                            <Badge className="badge--qisman">Kutmoqda</Badge>
                          )}
                        </td>
                        <td>{formatDate(user.created_at)}</td>
                        <td>
                          {user.manageable !== false && (actorIsAdmin || STAFF_ROLES.includes(user.role)) ? (
                            <RowActions>
                              {!user.is_active ? (
                                <button
                                  type="button"
                                  className="icon-btn"
                                  aria-label="Faollashtirish"
                                  title="Hisobni faollashtirish"
                                  onClick={() => activateMutation.mutate(user.id)}
                                  disabled={activateMutation.isPending}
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
                            </RowActions>
                          ) : null}
                        </td>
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
                    itemLabel="foydalanuvchi"
                  />
                ) : null}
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
            <button type="button" className="btn btn--secondary btn--md" onClick={closeModal}>
              <span>Bekor qilish</span>
            </button>
            <button type="button" className="btn btn--primary btn--md" onClick={() => onSubmit()} disabled={saving}>
              <span>Saqlash</span>
            </button>
          </>
        }
      >
        <form className="flex flex-col gap-4" onSubmit={onSubmit}>
          <Field label="F.I.Sh." error={form.formState.errors.full_name?.message}>
            <Input {...form.register('full_name')} invalid={!!form.formState.errors.full_name} />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Email" error={form.formState.errors.email?.message}>
              <Input {...form.register('email')} invalid={!!form.formState.errors.email} />
            </Field>
            <Field label="Telefon" error={form.formState.errors.phone?.message} optional>
              <Input {...form.register('phone')} placeholder="+998901234567" invalid={!!form.formState.errors.phone} />
            </Field>
          </div>
          <Field label="Rol">
            <Select {...form.register('role')} disabled={!actorIsAdmin && editing !== null && editing.id === actor?.id}>
              {assignableRoles.map((role) => <option key={role} value={role}>{USER_ROLE_LABEL[role]}</option>)}
            </Select>
          </Field>
          {!editing ? (
            <Field label="Parol" error={form.formState.errors.password?.message}>
              <Input type="password" {...form.register('password')} invalid={!!form.formState.errors.password} />
            </Field>
          ) : null}
          <Checkbox label="Faol hisob" {...form.register('is_active')} />
        </form>
      </Modal>

      <ConfirmModal
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && deleteMutation.mutate(deleting.id)}
        title="Foydalanuvchini o'chirish"
        description={`"${deleting?.full_name}" foydalanuvchisini o'chirishni tasdiqlaysizmi? Agar uning sotuvlari mavjud bo'lsa, o'chirish amalga oshmaydi.`}
        loading={deleteMutation.isPending}
      />
    </>
  );
}
