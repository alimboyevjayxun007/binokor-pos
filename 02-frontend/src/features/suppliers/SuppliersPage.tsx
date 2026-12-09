import { useEffect, useState } from 'react';
import { usePageClamp } from '@/shared/hooks';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Eye, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import {
  Badge, Breadcrumb, Button, CellMain, Checkbox, ConfirmModal, EmptyState, ErrorBlock,
  Field, Input, Modal, Num, PageHeader, Pagination, RowActions, Table, TableSkeleton,
  TableToolbar, TableWrap, Textarea, toast,
} from '@/shared/ui';
import { apiErrorMessage, deleteItem, getList, patchItem, postItem } from '@/shared/lib/api';
import type { ListParams } from '@/shared/lib/api';
import { formatMoney, formatPhone } from '@/shared/lib/format';
import { qk } from '@/shared/lib/queryKeys';
import type { Supplier } from '@/shared/types/domain';
import { can, useAuth } from '@/features/auth/auth.store';

const PHONE_REGEX = /^\+998\d{9}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const supplierSchema = z.object({
  name: z.string().trim().min(3, "Nomi kamida 3 ta belgidan iborat bo'lishi kerak"),
  contact_person: z.string(),
  phone: z.string().refine((v) => v === '' || PHONE_REGEX.test(v), {
    message: "Telefon +998XXXXXXXXX ko'rinishida bo'lishi kerak",
  }),
  email: z.string().refine((v) => v === '' || EMAIL_REGEX.test(v), {
    message: "Email noto'g'ri formatda",
  }),
  inn: z.string(),
  address: z.string(),
  is_active: z.boolean(),
});

type SupplierFormValues = z.infer<typeof supplierSchema>;

const EMPTY_FORM: SupplierFormValues = {
  name: '', contact_person: '', phone: '', email: '', inn: '', address: '', is_active: true,
};

export default function SuppliersPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const user = useAuth((s) => s.user);
  const canManage = can(user, 'suppliers.manage');

  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [deleting, setDeleting] = useState<Supplier | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const listParams: ListParams = { page, limit: 10, search: search || undefined };

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: qk.suppliers.list(listParams),
    queryFn: () => getList<Supplier>('/suppliers', listParams),
  });

  const form = useForm<SupplierFormValues>({ resolver: zodResolver(supplierSchema), defaultValues: EMPTY_FORM });

  function openCreate() {
    setEditing(null);
    form.reset(EMPTY_FORM);
    setModalOpen(true);
  }

  function openEdit(supplier: Supplier) {
    setEditing(supplier);
    form.reset({
      name: supplier.name,
      contact_person: supplier.contact_person ?? '',
      phone: supplier.phone ?? '',
      email: supplier.email ?? '',
      inn: supplier.inn ?? '',
      address: supplier.address ?? '',
      is_active: supplier.is_active,
    });
    setModalOpen(true);
  }

  function closeModal() {
    setModalOpen(false);
    setEditing(null);
  }

  const invalidate = () => queryClient.invalidateQueries({ queryKey: qk.suppliers.all() });

  const createMutation = useMutation({
    mutationFn: (payload: SupplierFormValues) =>
      postItem<Supplier>('/suppliers', {
        name: payload.name,
        contact_person: payload.contact_person || null,
        phone: payload.phone || null,
        email: payload.email || null,
        inn: payload.inn || null,
        address: payload.address || null,
        is_active: payload.is_active,
      }),
    onSuccess: () => {
      invalidate();
      toast.success("Yetkazib beruvchi qo'shildi");
      closeModal();
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  const updateMutation = useMutation({
    mutationFn: (payload: SupplierFormValues) =>
      patchItem<Supplier>(`/suppliers/${editing?.id}`, {
        name: payload.name,
        contact_person: payload.contact_person || null,
        phone: payload.phone || null,
        email: payload.email || null,
        inn: payload.inn || null,
        address: payload.address || null,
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
    mutationFn: (id: number) => deleteItem(`/suppliers/${id}`),
    onSuccess: () => {
      invalidate();
      toast.success("Yetkazib beruvchi o'chirildi");
      setDeleting(null);
    },
    onError: (err) => {
      toast.error(apiErrorMessage(err));
      setDeleting(null);
    },
  });

  const onSubmit = form.handleSubmit((values) => {
    if (editing) updateMutation.mutate(values);
    else createMutation.mutate(values);
  });

  const rows = data?.data ?? [];
  const meta = data?.meta;
  const saving = createMutation.isPending || updateMutation.isPending;

  usePageClamp(page, meta, setPage);

  return (
    <>
      <Breadcrumb items={[{ label: 'Bosh sahifa', to: '/' }, { label: 'Yetkazib beruvchilar' }]} />

      <PageHeader
        title="Yetkazib beruvchilar"
        subtitle={`Jami ${meta?.total ?? 0} ta yetkazib beruvchi`}
        actions={canManage ? (
          <Button variant="primary" icon={<Plus size={18} />} onClick={openCreate}>
            Yangi yetkazib beruvchi
          </Button>
        ) : undefined}
      />

      <div className="flex flex-col gap-5">
        <TableToolbar>
          <div className="relative w-[280px]">
            <Search
              size={16}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
              style={{ color: 'var(--neutral-400)' }}
            />
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Nomi, telefon yoki INN"
              className="input--icon-left"
              aria-label="Yetkazib beruvchilarni qidirish"
            />
          </div>
        </TableToolbar>

        {isError ? (
          <ErrorBlock message="Yetkazib beruvchilar ro'yxatini yuklab bo'lmadi." onRetry={() => refetch()} />
        ) : (
          <TableWrap>
            {isLoading ? (
              <Table>
                <thead>
                  <tr>
                    <th>Nomi</th>
                    <th>Mas'ul shaxs</th>
                    <th>Telefon</th>
                    <th>Email</th>
                    <th>INN</th>
                    <th className="table__num">Mahsulotlar</th>
                    <th className="table__num">Qarz</th>
                    <th>Holat</th>
                    <th></th>
                  </tr>
                </thead>
                <TableSkeleton rows={10} cols={9} />
              </Table>
            ) : rows.length === 0 ? (
              <EmptyState
                title="Yetkazib beruvchilar topilmadi"
                description="Filtr shartlarini o'zgartirib ko'ring yoki yangi yetkazib beruvchi qo'shing."
                action={canManage ? (
                  <Button variant="primary" icon={<Plus size={18} />} onClick={openCreate}>
                    Yangi yetkazib beruvchi
                  </Button>
                ) : undefined}
              />
            ) : (
              <>
                <Table>
                  <thead>
                    <tr>
                      <th>Nomi</th>
                      <th>Mas'ul shaxs</th>
                      <th>Telefon</th>
                      <th>Email</th>
                      <th>INN</th>
                      <th className="table__num">Mahsulotlar</th>
                      <th className="table__num">Qarz</th>
                      <th>Holat</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((supplier) => (
                      <tr key={supplier.id}>
                        <td>
                          <CellMain
                            media={
                              <span
                                className="flex items-center justify-center shrink-0"
                                style={{ width: 36, height: 36, borderRadius: 'var(--r-md)', background: 'var(--brand-100)', color: 'var(--brand-700)' }}
                                aria-hidden
                              >
                                <Building2 size={18} />
                              </span>
                            }
                            // UX-FIX (2026-11-14) — `ProductsPage.tsx` dagi kabi
                            // (mahsulot nomi `<Link>`) izchillik: ta'minotchi
                            // nomi endi ham havola, ilgari faqat kichik "Batafsil"
                            // ko'z ikonkasi orqali tafsilotga o'tish mumkin edi.
                            title={<Link to={`/suppliers/${supplier.id}`}>{supplier.name}</Link>}
                            subtitle={supplier.address ?? '—'}
                          />
                        </td>
                        <td>{supplier.contact_person ?? <span className="muted">—</span>}</td>
                        <td>{formatPhone(supplier.phone)}</td>
                        <td>{supplier.email ?? <span className="muted">—</span>}</td>
                        <td>{supplier.inn ? supplier.inn : <span className="muted">—</span>}</td>
                        <td className="table__num"><Num value={supplier.product_count ?? 0} suffix="ta" /></td>
                        <td className="table__num">
                          <Num tone={(supplier.debt ?? 0) > 0 ? 'danger' : undefined}>{formatMoney(supplier.debt ?? 0)}</Num>
                        </td>
                        <td>
                          {supplier.is_active ? (
                            <Badge className="badge--yetkazilgan">Faol</Badge>
                          ) : (
                            <Badge className="bg-[var(--neutral-100)] text-[var(--text-secondary)]">Nofaol</Badge>
                          )}
                        </td>
                        <td>
                          <RowActions>
                            <button type="button" className="icon-btn" aria-label="Batafsil" onClick={() => navigate(`/suppliers/${supplier.id}`)}>
                              <Eye size={16} />
                            </button>
                            {canManage ? (
                              <>
                                <button type="button" className="icon-btn" aria-label="Tahrirlash" onClick={() => openEdit(supplier)}>
                                  <Pencil size={16} />
                                </button>
                                <button type="button" className="icon-btn" aria-label="O'chirish" onClick={() => setDeleting(supplier)}>
                                  <Trash2 size={16} />
                                </button>
                              </>
                            ) : null}
                          </RowActions>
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
                    itemLabel="yetkazib beruvchi"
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
        title={editing ? 'Yetkazib beruvchini tahrirlash' : "Yangi yetkazib beruvchi qo'shish"}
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
          <Field label="Nomi" error={form.formState.errors.name?.message}>
            <Input {...form.register('name')} invalid={!!form.formState.errors.name} />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Mas'ul shaxs" optional>
              <Input {...form.register('contact_person')} />
            </Field>
            <Field label="Telefon" error={form.formState.errors.phone?.message} optional>
              <Input {...form.register('phone')} placeholder="+998901234567" invalid={!!form.formState.errors.phone} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Email" error={form.formState.errors.email?.message} optional>
              <Input {...form.register('email')} invalid={!!form.formState.errors.email} />
            </Field>
            <Field label="INN" optional>
              <Input {...form.register('inn')} />
            </Field>
          </div>
          <Field label="Manzil" optional>
            <Textarea rows={3} {...form.register('address')} />
          </Field>
          <Checkbox label="Faol" {...form.register('is_active')} />
        </form>
      </Modal>

      <ConfirmModal
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && deleteMutation.mutate(deleting.id)}
        title="Yetkazib beruvchini o'chirish"
        description={`"${deleting?.name}" yetkazib beruvchisini o'chirishni tasdiqlaysizmi? Agar unga tegishli mahsulotlar mavjud bo'lsa, o'chirish amalga oshmaydi.`}
        loading={deleteMutation.isPending}
      />
    </>
  );
}
