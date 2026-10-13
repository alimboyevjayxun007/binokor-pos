import { useEffect, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import {
  Avatar, Badge, Breadcrumb, Button, CellMain, Chip, ConfirmModal, EmptyState,
  ErrorBlock, Field, Input, Modal, Num, PageHeader, Pagination, RowActions, Select,
  StatBox, Table, TableSkeleton, TableToolbar, TableWrap, Textarea, toast,
} from '@/shared/ui';
import { apiErrorMessage, deleteItem, getList, patchItem, postItem } from '@/shared/lib/api';
import type { ListParams } from '@/shared/lib/api';
import { formatDate, formatMoney, formatPhone } from '@/shared/lib/format';
import { csvFileName, downloadCsv, type CsvColumn } from '@/shared/lib/csv';
import { qk } from '@/shared/lib/queryKeys';
import { CUSTOMER_TYPES, CUSTOMER_TYPE_LABEL, type Customer, type CustomerType } from '@/shared/types/domain';

const PHONE_REGEX = /^\+998\d{9}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const customerSchema = z
  .object({
    full_name: z.string().trim().min(3, "Ism kamida 3 ta belgidan iborat bo'lishi kerak"),
    type: z.enum(CUSTOMER_TYPES),
    phone: z.string().refine((v) => v === '' || PHONE_REGEX.test(v), {
      message: "Telefon +998XXXXXXXXX ko'rinishida bo'lishi kerak",
    }),
    email: z.string().refine((v) => v === '' || EMAIL_REGEX.test(v), {
      message: "Email noto'g'ri formatda",
    }),
    inn: z.string(),
    address: z.string(),
  })
  .superRefine((data, ctx) => {
    if (data.type === 'YURIDIK' && !/^\d{9}$/.test(data.inn)) {
      ctx.addIssue({ code: 'custom', path: ['inn'], message: "INN 9 ta raqamdan iborat bo'lishi kerak" });
    }
  });

type CustomerFormValues = z.infer<typeof customerSchema>;

const EMPTY_FORM: CustomerFormValues = { full_name: '', type: 'JISMONIY', phone: '', email: '', inn: '', address: '' };

type SortOption = 'debt' | 'total_purchase' | 'created_at';

/** Mijozlar jadvalining CSV ustunlari. */
const CUSTOMER_CSV: CsvColumn<Customer>[] = [
  { header: 'Mijoz', value: (c) => c.full_name },
  { header: 'Turi', value: (c) => CUSTOMER_TYPE_LABEL[c.type] },
  { header: 'Telefon', value: (c) => c.phone },
  { header: 'Email', value: (c) => c.email },
  { header: 'INN', value: (c) => c.inn },
  { header: 'Manzil', value: (c) => c.address },
  { header: 'Sotuvlar soni', value: (c) => c.order_count ?? 0 },
  { header: 'Jami xarid', value: (c) => c.total_purchase ?? 0 },
  { header: 'Qarzi', value: (c) => c.debt },
];

export default function CustomersPage() {
  const queryClient = useQueryClient();

  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<CustomerType | ''>('');
  const [sortBy, setSortBy] = useState<SortOption>('debt');
  const [onlyDebtors, setOnlyDebtors] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [deleting, setDeleting] = useState<Customer | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const listParams: ListParams = {
    page,
    limit: 10,
    sortBy,
    sortOrder: 'DESC',
    search: search || undefined,
    type: typeFilter || undefined,
    onlyDebtors: onlyDebtors || undefined,
  };

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: qk.customers.list(listParams),
    queryFn: () => getList<Customer>('/customers', listParams),
  });

  const { data: statsData } = useQuery({
    queryKey: qk.customers.list({ limit: 200 }),
    queryFn: () => getList<Customer>('/customers', { limit: 200 }),
  });

  const statsRows = statsData?.data ?? [];
  const jismoniySoni = statsRows.filter((c) => c.type === 'JISMONIY').length;
  const yuridikSoni = statsRows.filter((c) => c.type === 'YURIDIK').length;
  const qarzdorlar = statsRows.filter((c) => c.debt > 0);
  const jamiQarz = qarzdorlar.reduce((sum, c) => sum + c.debt, 0);
  const jamiMijoz = statsData?.meta.total ?? statsRows.length;

  const form = useForm<CustomerFormValues>({ resolver: zodResolver(customerSchema), defaultValues: EMPTY_FORM });
  const customerType = useWatch({ control: form.control, name: 'type' });

  function openCreate() {
    setEditing(null);
    form.reset(EMPTY_FORM);
    setModalOpen(true);
  }

  function openEdit(customer: Customer) {
    setEditing(customer);
    form.reset({
      full_name: customer.full_name,
      type: customer.type,
      phone: customer.phone ?? '',
      email: customer.email ?? '',
      inn: customer.inn ?? '',
      address: customer.address ?? '',
    });
    setModalOpen(true);
  }

  function closeModal() {
    setModalOpen(false);
    setEditing(null);
  }

  const invalidate = () => queryClient.invalidateQueries({ queryKey: qk.customers.all() });

  const createMutation = useMutation({
    mutationFn: (payload: CustomerFormValues) =>
      postItem<Customer>('/customers', {
        full_name: payload.full_name,
        type: payload.type,
        phone: payload.phone || null,
        email: payload.email || null,
        inn: payload.inn || null,
        address: payload.address || null,
      }),
    onSuccess: () => {
      invalidate();
      toast.success("Mijoz qo'shildi");
      closeModal();
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  const updateMutation = useMutation({
    mutationFn: (payload: CustomerFormValues) =>
      patchItem<Customer>(`/customers/${editing?.id}`, {
        full_name: payload.full_name,
        type: payload.type,
        phone: payload.phone || null,
        email: payload.email || null,
        inn: payload.inn || null,
        address: payload.address || null,
      }),
    onSuccess: () => {
      invalidate();
      toast.success("O'zgarishlar saqlandi");
      closeModal();
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => deleteItem(`/customers/${id}`),
    onSuccess: () => {
      invalidate();
      toast.success("Mijoz o'chirildi");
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

  return (
    <>
      <Breadcrumb items={[{ label: 'Bosh sahifa', to: '/' }, { label: 'Mijozlar' }]} />

      <PageHeader
        title="Mijozlar"
        subtitle={`Jami ${jamiMijoz} ta mijoz · umumiy qarz ${formatMoney(jamiQarz)}`}
        actions={
          <>
            <Button
              variant="secondary"
              icon={<Download size={18} />}
              onClick={() => downloadCsv(csvFileName('mijozlar'), rows, CUSTOMER_CSV)}
            >
              Eksport
            </Button>
            <Button variant="primary" icon={<Plus size={18} />} onClick={openCreate}>Yangi mijoz</Button>
          </>
        }
      />

      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <StatBox label="Jami mijozlar" value={jamiMijoz} />
          <StatBox label="Jismoniy shaxs" value={jismoniySoni} />
          <StatBox label="Yuridik shaxs" value={yuridikSoni} />
          <StatBox label="Qarzdorlar" value={qarzdorlar.length} tone="danger" hint={formatMoney(jamiQarz)} />
        </div>

        <TableToolbar
          filters={
            <>
              <div className="w-[180px]">
                <Select
                  value={typeFilter}
                  onChange={(e) => { setTypeFilter(e.target.value as CustomerType | ''); setPage(1); }}
                  aria-label="Mijoz turi bo'yicha filtr"
                >
                  <option value="">Barchasi</option>
                  {CUSTOMER_TYPES.map((t) => <option key={t} value={t}>{CUSTOMER_TYPE_LABEL[t]}</option>)}
                </Select>
              </div>
              <div className="w-[190px]">
                <Select
                  value={sortBy}
                  onChange={(e) => { setSortBy(e.target.value as SortOption); setPage(1); }}
                  aria-label="Saralash"
                >
                  <option value="debt">Qarzi bo'yicha</option>
                  <option value="total_purchase">Jami xarid bo'yicha</option>
                  <option value="created_at">Yangi qo'shilgan</option>
                </Select>
              </div>
              <Chip active={onlyDebtors} onClick={() => { setOnlyDebtors((v) => !v); setPage(1); }}>
                Faqat qarzdorlar
              </Chip>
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
              placeholder="Ism, telefon yoki INN"
              className="pl-9"
              aria-label="Mijozlarni qidirish"
            />
          </div>
        </TableToolbar>

        {isError ? (
          <ErrorBlock message="Mijozlar ro'yxatini yuklab bo'lmadi." onRetry={() => refetch()} />
        ) : (
          <TableWrap>
            {isLoading ? (
              <Table>
                <thead>
                  <tr>
                    <th>Mijoz</th>
                    <th>Turi</th>
                    <th>Telefon</th>
                    <th>INN</th>
                    <th className="table__num">Sotuvlar</th>
                    <th className="table__num">Jami xarid</th>
                    <th className="table__num">Qarzi</th>
                    <th>Oxirgi sotuv</th>
                    <th></th>
                  </tr>
                </thead>
                <TableSkeleton rows={10} cols={9} />
              </Table>
            ) : rows.length === 0 ? (
              <EmptyState
                title="Mijozlar topilmadi"
                description="Filtr shartlarini o'zgartirib ko'ring yoki yangi mijoz qo'shing."
                action={<Button variant="primary" icon={<Plus size={18} />} onClick={openCreate}>Yangi mijoz</Button>}
              />
            ) : (
              <>
                <Table>
                  <thead>
                    <tr>
                      <th>Mijoz</th>
                      <th>Turi</th>
                      <th>Telefon</th>
                      <th>INN</th>
                      <th className="table__num">Sotuvlar</th>
                      <th className="table__num">Jami xarid</th>
                      <th className="table__num">Qarzi</th>
                      <th>Oxirgi sotuv</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((customer) => (
                      <tr key={customer.id}>
                        <td>
                          <CellMain
                            media={
                              <Avatar
                                name={customer.full_name}
                                tone={customer.type === 'YURIDIK' ? 'brand' : 'accent'}
                                size="sm"
                              />
                            }
                            title={customer.full_name}
                            subtitle={customer.email ?? '—'}
                          />
                        </td>
                        <td>
                          {customer.type === 'YURIDIK' ? (
                            <Badge className="badge--tasdiqlangan">{CUSTOMER_TYPE_LABEL.YURIDIK}</Badge>
                          ) : (
                            <Badge className="bg-[var(--neutral-100)] text-[var(--text-secondary)]">
                              {CUSTOMER_TYPE_LABEL.JISMONIY}
                            </Badge>
                          )}
                        </td>
                        <td>{formatPhone(customer.phone)}</td>
                        <td>{customer.inn ? customer.inn : <span className="muted">—</span>}</td>
                        <td className="table__num"><Num value={customer.order_count ?? 0} /></td>
                        <td className="table__num"><Num>{formatMoney(customer.total_purchase ?? 0)}</Num></td>
                        <td className="table__num">
                          {customer.debt > 0 ? (
                            <Num tone="danger">{formatMoney(customer.debt)}</Num>
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                        <td>{formatDate(customer.last_order_at)}</td>
                        <td>
                          <RowActions>
                            <button type="button" className="icon-btn" aria-label="Tahrirlash" onClick={() => openEdit(customer)}>
                              <Pencil size={16} />
                            </button>
                            <button type="button" className="icon-btn" aria-label="O'chirish" onClick={() => setDeleting(customer)}>
                              <Trash2 size={16} />
                            </button>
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
                    itemLabel="mijoz"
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
        title={editing ? 'Mijozni tahrirlash' : "Yangi mijoz qo'shish"}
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
          <Field label="Ism" error={form.formState.errors.full_name?.message}>
            <Input {...form.register('full_name')} invalid={!!form.formState.errors.full_name} />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Turi">
              <Select {...form.register('type')}>
                {CUSTOMER_TYPES.map((t) => <option key={t} value={t}>{CUSTOMER_TYPE_LABEL[t]}</option>)}
              </Select>
            </Field>
            <Field label="Telefon" error={form.formState.errors.phone?.message} optional>
              <Input {...form.register('phone')} placeholder="+998901234567" invalid={!!form.formState.errors.phone} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Email" error={form.formState.errors.email?.message} optional>
              <Input {...form.register('email')} invalid={!!form.formState.errors.email} />
            </Field>
            {customerType === 'YURIDIK' ? (
              <Field label="INN" error={form.formState.errors.inn?.message}>
                <Input {...form.register('inn')} invalid={!!form.formState.errors.inn} />
              </Field>
            ) : null}
          </div>
          <Field label="Manzil" optional>
            <Textarea rows={3} {...form.register('address')} />
          </Field>
        </form>
      </Modal>

      <ConfirmModal
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && deleteMutation.mutate(deleting.id)}
        title="Mijozni o'chirish"
        description={`"${deleting?.full_name}" mijozini o'chirishni tasdiqlaysizmi? Agar bu mijozning sotuvlari mavjud bo'lsa, o'chirish amalga oshmaydi.`}
        loading={deleteMutation.isPending}
      />
    </>
  );
}
