/**
 * B.1 (SA-PANEL-SPEC.md) — SA-01/SA-02: do'konlar ro'yxati, yaratish,
 * bloklash/faollashtirish.
 *
 * Marshrut `/superadmin/stores`, `RequireRole roles={['SUPERADMIN']}`
 * ostida (`router.tsx`) — sahifa ICHIDA qo'shimcha rol-shartli render YO'Q
 * (C.1 — "phantom UI" oldini olish qoidasi, boshqa 4 rol bu sahifani
 * UMUMAN ko'rmaydi).
 *
 * ⚠️ Spetsifikatsiyadan CHETLASHISH (hisobotda asoslangan) — B.1 "Tahrirlash"
 * va "O'chirish" tugmalarini ham so'ragan edi, LEKIN backend (SA-backend
 * agenti, ko'rik 2026-11-27) `PATCH /superadmin/stores/:id`ni ATAYLAB
 * FAQAT `{is_active}` bilan cheklab qo'shdi — `UpdateStoreStatusDto`dagi
 * izoh: "name/legal_name/boshqa maydonlarni tahrirlash UMUMAN so'ralmagan...
 * bitta DTO — bitta aniq maqsad". `DELETE /superadmin/stores/:id` esa
 * UMUMAN qo'shilmadi (backend e2e testida ham yo'q). Shuning uchun bu
 * sahifada FAQAT Yaratish/Ro'yxat/Bloklash-Faollashtirish qoladi —
 * mavjud BO'LMAGAN endpointlarga ishora qiluvchi "doim 404" tugmalar
 * frontendda QASDAN YOZILMAYDI (spetsifikatsiyaning o'zi ham "imkonsiz
 * holatni oldindan olib tashlash" falsafasini bir necha joyda talab
 * qiladi — bu yerda xuddi shu mantiq, faqat butun amal darajasida).
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2, Lock, Plus, Search, Unlock } from 'lucide-react';
import {
  Badge, Breadcrumb, Button, CellMain, ConfirmModal, EmptyState, ErrorBlock, Field, Input,
  Modal, PageHeader, Pagination, RowActions, Select, Table, TableSkeleton, TableToolbar,
  TableWrap, toast,
} from '@/shared/ui';
import { apiErrorMessage } from '@/shared/lib/api';
import { formatDate } from '@/shared/lib/format';
import type { SuperadminStore } from '@/shared/types/domain';
import { usePageClamp } from '@/shared/hooks';
import { useCreateStore, useSetStoreActive, useSuperadminStores, type CreateStorePayload } from './superadmin.api';

const STATUS_FILTERS = [
  { value: '', label: 'Hammasi' },
  { value: 'true', label: 'Faol' },
  { value: 'false', label: 'Bloklangan' },
] as const;
type StatusFilter = (typeof STATUS_FILTERS)[number]['value'];

const EMPTY_FORM: CreateStorePayload = { name: '', legal_name: '', inn: '', address: '', phone: '' };

export default function SuperadminStoresPage() {
  const navigate = useNavigate();

  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('');

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState<CreateStorePayload>(EMPTY_FORM);

  const [blocking, setBlocking] = useState<SuperadminStore | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const listParams = {
    page, limit: 10, search: search || undefined,
    isActive: statusFilter === '' ? undefined : statusFilter,
  };

  const { data, isLoading, isError, refetch } = useSuperadminStores(listParams);
  const rows = data?.data ?? [];
  const meta = data?.meta;
  usePageClamp(page, meta, setPage);

  const createMutation = useCreateStore();
  const setActiveMutation = useSetStoreActive();

  function openCreate() {
    setCreateForm(EMPTY_FORM);
    setCreateOpen(true);
  }

  function submitCreate() {
    if (!createForm.name.trim()) {
      toast.error("Do'kon nomi majburiy");
      return;
    }
    createMutation.mutate(createForm, {
      onSuccess: (store) => {
        toast.success("Do'kon yaratildi");
        setCreateOpen(false);
        navigate(`/superadmin/stores/${store.id}`);
      },
      onError: (err) => toast.error(apiErrorMessage(err)),
    });
  }

  function activate(store: SuperadminStore) {
    setActiveMutation.mutate({ id: store.id, isActive: true }, {
      onSuccess: () => toast.success("Do'kon faollashtirildi"),
      onError: (err) => toast.error(apiErrorMessage(err)),
    });
  }

  function confirmBlock() {
    if (!blocking) return;
    setActiveMutation.mutate({ id: blocking.id, isActive: false }, {
      onSuccess: () => {
        toast.success("Do'kon bloklandi");
        setBlocking(null);
      },
      onError: (err) => toast.error(apiErrorMessage(err)),
    });
  }

  return (
    <>
      <Breadcrumb items={[{ label: 'Boshqaruv paneli', to: '/superadmin' }, { label: "Do'konlar" }]} />

      <PageHeader
        title="Do'konlar"
        subtitle={`Jami ${meta?.total ?? 0} ta do'kon`}
        actions={
          <Button variant="primary" icon={<Plus size={18} />} onClick={openCreate}>
            Yangi do'kon
          </Button>
        }
      />

      <div className="flex flex-col gap-5">
        <TableToolbar
          filters={
            <div className="w-[200px]">
              <Select
                value={statusFilter}
                onChange={(e) => { setStatusFilter(e.target.value as StatusFilter); setPage(1); }}
                aria-label="Holat bo'yicha filtr"
              >
                {STATUS_FILTERS.map((opt) => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
              </Select>
            </div>
          }
        >
          <div className="relative w-[280px]">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--neutral-400)' }} />
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Do'kon nomi"
              className="input--icon-left"
              aria-label="Do'konlarni qidirish"
            />
          </div>
        </TableToolbar>

        {isError ? (
          <ErrorBlock message="Do'konlar ro'yxatini yuklab bo'lmadi." onRetry={() => refetch()} />
        ) : (
          <TableWrap>
            {isLoading ? (
              <Table>
                <thead>
                  <tr>
                    <th>Nom</th><th>STIR</th><th>Xodimlar</th><th>Holat</th><th>Yaratilgan</th><th></th>
                  </tr>
                </thead>
                <TableSkeleton rows={8} cols={6} />
              </Table>
            ) : rows.length === 0 ? (
              <EmptyState
                title="Do'konlar yo'q"
                icon={<Building2 size={24} />}
                action={<Button variant="primary" icon={<Plus size={18} />} onClick={openCreate}>Yangi do'kon</Button>}
              />
            ) : (
              <>
                <Table>
                  <thead>
                    <tr>
                      <th>Nom</th><th>STIR</th><th>Xodimlar</th><th>Holat</th><th>Yaratilgan</th><th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((store) => (
                      <tr key={store.id}>
                        <td>
                          <button
                            type="button"
                            className="bg-transparent border-0 p-0 text-left cursor-pointer"
                            onClick={() => navigate(`/superadmin/stores/${store.id}`)}
                          >
                            <CellMain title={store.name} subtitle={store.legal_name ?? '—'} />
                          </button>
                        </td>
                        <td>{store.inn ?? '—'}</td>
                        <td>{store.employee_count}</td>
                        <td>
                          {store.is_active ? (
                            <Badge className="badge--yetkazilgan">Faol</Badge>
                          ) : (
                            <Badge className="badge--bekor">Bloklangan</Badge>
                          )}
                          {store.access_restricted && (
                            <Badge className="badge--bekor ml-1">
                              {store.restricted_reason === 'MANUAL' ? 'Cheklangan' : 'Obuna tugagan'}
                            </Badge>
                          )}
                        </td>
                        <td>{formatDate(store.created_at)}</td>
                        <td>
                          <RowActions>
                            {store.is_active ? (
                              <button type="button" className="icon-btn" aria-label="Bloklash" onClick={() => setBlocking(store)}>
                                <Lock size={16} />
                              </button>
                            ) : (
                              <button type="button" className="icon-btn" aria-label="Faollashtirish" onClick={() => activate(store)}>
                                <Unlock size={16} />
                              </button>
                            )}
                          </RowActions>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
                {meta ? (
                  <Pagination page={page} totalPages={meta.totalPages} total={meta.total} limit={meta.limit} onChange={setPage} itemLabel="do'kon" />
                ) : null}
              </>
            )}
          </TableWrap>
        )}
      </div>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Yangi do'kon"
        footer={
          <>
            <button type="button" className="btn btn--secondary btn--md" onClick={() => setCreateOpen(false)}><span>Bekor qilish</span></button>
            <button type="button" className="btn btn--primary btn--md" onClick={submitCreate} disabled={createMutation.isPending}><span>Saqlash</span></button>
          </>
        }
      >
        <StoreForm value={createForm} onChange={setCreateForm} />
      </Modal>

      <ConfirmModal
        open={!!blocking}
        onClose={() => setBlocking(null)}
        onConfirm={confirmBlock}
        title="Do'konni bloklash"
        description="Bu do'konning BARCHA xodimlari endi tizimga kira olmaydi."
        confirmLabel="Bloklash"
        loading={setActiveMutation.isPending}
      />
    </>
  );
}

function StoreForm({ value, onChange }: { value: CreateStorePayload; onChange: (v: CreateStorePayload) => void }) {
  return (
    <div className="flex flex-col gap-4">
      <Field label="Nom" htmlFor="store-name">
        <Input id="store-name" value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} />
      </Field>
      <Field label="Yuridik nomi" htmlFor="store-legal-name" optional>
        <Input id="store-legal-name" value={value.legal_name ?? ''} onChange={(e) => onChange({ ...value, legal_name: e.target.value })} />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="STIR" htmlFor="store-inn" optional>
          <Input id="store-inn" value={value.inn ?? ''} onChange={(e) => onChange({ ...value, inn: e.target.value })} />
        </Field>
        <Field label="Telefon" htmlFor="store-phone" optional>
          <Input id="store-phone" value={value.phone ?? ''} onChange={(e) => onChange({ ...value, phone: e.target.value })} />
        </Field>
      </div>
      <Field label="Manzil" htmlFor="store-address" optional>
        <Input id="store-address" value={value.address ?? ''} onChange={(e) => onChange({ ...value, address: e.target.value })} />
      </Field>
    </div>
  );
}
