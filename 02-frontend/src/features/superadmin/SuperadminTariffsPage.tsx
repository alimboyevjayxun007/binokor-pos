/** ADR-15/16 — tariffs: list, create/edit dialog, active toggle. Limits left empty mean unlimited. */
import { useEffect, useState } from 'react';
import { Pencil, Plus, Search } from 'lucide-react';
import {
  Badge, Breadcrumb, Button, Checkbox, EmptyState, ErrorBlock, Field, Input, Modal, PageHeader, Pagination,
  Switch, Table, TableSkeleton, TableToolbar, TableWrap, Textarea, toast, Select,
} from '@/shared/ui';
import { apiErrorMessage } from '@/shared/lib/api';
import { formatMoney } from '@/shared/lib/format';
import { usePageClamp } from '@/shared/hooks';
import type { SuperadminTariff } from '@/shared/types/subscription';
import { limitText } from '@/features/subscription/subscription.util';
import {
  useSaveTariff, useSetTariffActive, useSuperadminTariffs, type TariffPayload,
} from './superadmin-billing.api';

const LIMIT = 20;
const CODE_RE = /^[a-z0-9][a-z0-9_-]{1,49}$/;

interface TariffForm {
  code: string;
  name: string;
  description: string;
  price: string;
  period_days: string;
  trial_days: string;
  /** Empty string = unlimited. */
  max_users: string;
  max_warehouses: string;
  max_products: string;
  sort_order: string;
  is_active: boolean;
}

const EMPTY_FORM: TariffForm = {
  code: '', name: '', description: '', price: '0', period_days: '30', trial_days: '0',
  max_users: '', max_warehouses: '', max_products: '', sort_order: '0', is_active: true,
};

const LIMIT_FIELDS = [
  { key: 'max_users', label: 'Foydalanuvchilar' },
  { key: 'max_warehouses', label: 'Omborlar' },
  { key: 'max_products', label: 'Mahsulotlar' },
] as const;

function toForm(t: SuperadminTariff): TariffForm {
  return {
    code: t.code, name: t.name, description: t.description ?? '', price: String(t.price),
    period_days: String(t.period_days), trial_days: String(t.trial_days),
    max_users: t.max_users === null ? '' : String(t.max_users),
    max_warehouses: t.max_warehouses === null ? '' : String(t.max_warehouses),
    max_products: t.max_products === null ? '' : String(t.max_products),
    sort_order: String(t.sort_order), is_active: t.is_active,
  };
}

const isInt = (v: string) => /^\d+$/.test(v.trim());

/** Returns an error text or the payload. */
function buildPayload(form: TariffForm, creating: boolean): { error: string } | { payload: TariffPayload } {
  if (creating && !CODE_RE.test(form.code)) {
    return { error: "Kod kichik harf, raqam, '-' yoki '_' dan iborat bo'lishi kerak (2–50 belgi)." };
  }
  if (!form.name.trim()) return { error: 'Nomini kiriting.' };
  const price = Number(form.price);
  if (form.price.trim() === '' || !Number.isFinite(price) || price < 0) return { error: "Narx 0 yoki undan katta bo'lishi kerak." };
  if (!isInt(form.period_days) || Number(form.period_days) < 1) return { error: "Davr kamida 1 kun bo'lishi kerak." };
  if (!isInt(form.trial_days)) return { error: "Sinov kunlari butun son bo'lishi kerak." };
  if (!isInt(form.sort_order)) return { error: "Tartib raqami butun son bo'lishi kerak." };
  for (const { key, label } of LIMIT_FIELDS) {
    if (form[key].trim() !== '' && !isInt(form[key])) return { error: `${label} limiti butun son bo'lishi kerak.` };
  }
  const limit = (v: string) => (v.trim() === '' ? null : Number(v));
  const payload: TariffPayload = {
    name: form.name.trim(),
    description: form.description.trim() || null,
    price,
    period_days: Number(form.period_days),
    trial_days: Number(form.trial_days),
    max_users: limit(form.max_users),
    max_warehouses: limit(form.max_warehouses),
    max_products: limit(form.max_products),
    sort_order: Number(form.sort_order),
    is_active: form.is_active,
  };
  if (creating) payload.code = form.code;
  return { payload };
}

export default function SuperadminTariffsPage() {
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState('');
  const [editing, setEditing] = useState<SuperadminTariff | 'new' | null>(null);
  const [form, setForm] = useState<TariffForm>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => { setSearch(searchInput.trim()); setPage(1); }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const query = useSuperadminTariffs({
    page, limit: LIMIT, search: search || undefined, isActive: activeFilter || undefined,
    sortBy: 'sort_order', sortOrder: 'ASC',
  });
  usePageClamp(page, query.data?.meta, setPage);
  const save = useSaveTariff();
  const toggle = useSetTariffActive();

  function openCreate() {
    setForm(EMPTY_FORM);
    setFormError(null);
    setEditing('new');
  }

  function openEdit(t: SuperadminTariff) {
    setForm(toForm(t));
    setFormError(null);
    setEditing(t);
  }

  function submit() {
    const built = buildPayload(form, editing === 'new');
    if ('error' in built) return setFormError(built.error);
    setFormError(null);
    save.mutate(
      { id: editing === 'new' || editing === null ? undefined : editing.id, payload: built.payload },
      {
        onSuccess: () => {
          toast.success(editing === 'new' ? 'Tarif yaratildi' : 'Tarif saqlandi');
          setEditing(null);
        },
        onError: (err) => setFormError(apiErrorMessage(err)),
      },
    );
  }

  function setActive(t: SuperadminTariff, isActive: boolean) {
    toggle.mutate({ id: t.id, isActive }, {
      onSuccess: () => toast.success(isActive ? 'Tarif faollashtirildi' : 'Tarif nofaol qilindi'),
      onError: (err) => toast.error(apiErrorMessage(err)),
    });
  }

  const set = <K extends keyof TariffForm>(key: K, value: TariffForm[K]) => setForm((f) => ({ ...f, [key]: value }));
  const rows = query.data?.data ?? [];

  return (
    <>
      <Breadcrumb items={[{ label: 'Boshqaruv paneli', to: '/superadmin' }, { label: 'Tariflar' }]} />
      <PageHeader
        title="Tariflar"
        subtitle="Obuna tariflari va limitlari"
        actions={<Button variant="primary" icon={<Plus size={16} />} onClick={openCreate}>Yangi tarif</Button>}
      />

      <TableToolbar
        filters={
          <Select aria-label="Holat" value={activeFilter} onChange={(e) => { setActiveFilter(e.target.value); setPage(1); }}>
            <option value="">Hammasi</option>
            <option value="true">Faol</option>
            <option value="false">Nofaol</option>
          </Select>
        }
      >
        <div className="relative w-[280px]">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--neutral-400)' }} />
          <Input
            aria-label="Qidirish" placeholder="Nom yoki kod" className="input--icon-left"
            value={searchInput} onChange={(e) => setSearchInput(e.target.value)}
          />
        </div>
      </TableToolbar>

      {query.isError ? (
        <ErrorBlock message={apiErrorMessage(query.error)} onRetry={() => query.refetch()} />
      ) : (
        <TableWrap>
          <Table>
            <thead>
              <tr>
                <th>Kod</th><th>Nomi</th><th>Narx</th><th>Davr</th><th>Sinov</th><th>Limitlar (F / O / M)</th>
                <th>Obunalar</th><th>Faol</th><th></th>
              </tr>
            </thead>
            {query.isLoading ? (
              <TableSkeleton rows={4} cols={9} />
            ) : (
              <tbody>
                {rows.map((t) => (
                  <tr key={t.id}>
                    <td>{t.code}</td>
                    <td>{t.name} {!t.is_active ? <Badge className="badge--bekor">Nofaol</Badge> : null}</td>
                    <td>{formatMoney(t.price)}</td>
                    <td>{t.period_days} kun</td>
                    <td>{t.trial_days} kun</td>
                    <td>{limitText(t.max_users)} / {limitText(t.max_warehouses)} / {limitText(t.max_products)}</td>
                    <td>{t.subscriptions_count}</td>
                    <td>
                      <Switch
                        aria-label={`${t.name} faol`} checked={t.is_active} disabled={toggle.isPending}
                        onChange={(e) => setActive(t, e.target.checked)}
                      />
                    </td>
                    <td>
                      <button type="button" className="icon-btn" aria-label={`${t.name} tahrirlash`} onClick={() => openEdit(t)}>
                        <Pencil size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            )}
          </Table>
        </TableWrap>
      )}
      {!query.isLoading && !query.isError && rows.length === 0 ? (
        <EmptyState title="Tarif topilmadi" description="Yangi tarif yarating yoki filtrni o'zgartiring." />
      ) : null}
      {query.data ? (
        <Pagination
          page={query.data.meta.page} totalPages={query.data.meta.totalPages} total={query.data.meta.total}
          limit={LIMIT} onChange={setPage} itemLabel="tarif"
        />
      ) : null}

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'Yangi tarif' : 'Tarifni tahrirlash'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)}>Bekor qilish</Button>
            <Button variant="primary" loading={save.isPending} onClick={submit}>Saqlash</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Field label="Kod" htmlFor="tariff-code" hint={editing === 'new' ? 'Keyin o\'zgartirib bo\'lmaydi' : undefined}>
            <Input id="tariff-code" value={form.code} disabled={editing !== 'new'} onChange={(e) => set('code', e.target.value)} />
          </Field>
          <Field label="Nomi" htmlFor="tariff-name">
            <Input id="tariff-name" value={form.name} onChange={(e) => set('name', e.target.value)} />
          </Field>
          <Field label="Tavsif" htmlFor="tariff-desc" optional>
            <Textarea id="tariff-desc" value={form.description} onChange={(e) => set('description', e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Narx (so'm)" htmlFor="tariff-price">
              <Input id="tariff-price" inputMode="decimal" value={form.price} onChange={(e) => set('price', e.target.value)} />
            </Field>
            <Field label="Davr (kun)" htmlFor="tariff-period">
              <Input id="tariff-period" inputMode="numeric" value={form.period_days} onChange={(e) => set('period_days', e.target.value)} />
            </Field>
            <Field label="Sinov (kun)" htmlFor="tariff-trial">
              <Input id="tariff-trial" inputMode="numeric" value={form.trial_days} onChange={(e) => set('trial_days', e.target.value)} />
            </Field>
            <Field label="Tartib raqami" htmlFor="tariff-sort">
              <Input id="tariff-sort" inputMode="numeric" value={form.sort_order} onChange={(e) => set('sort_order', e.target.value)} />
            </Field>
          </div>
          <div className="grid grid-cols-3 gap-3">
            {LIMIT_FIELDS.map(({ key, label }) => (
              <Field key={key} label={`${label} limiti`} htmlFor={`tariff-${key}`} hint="Bo'sh = cheksiz">
                <Input
                  id={`tariff-${key}`} inputMode="numeric" placeholder="Cheksiz"
                  value={form[key]} onChange={(e) => set(key, e.target.value)}
                />
              </Field>
            ))}
          </div>
          <Checkbox label="Faol" checked={form.is_active} onChange={(e) => set('is_active', e.target.checked)} />
          {formError ? <p className="field__error" role="alert">{formError}</p> : null}
        </div>
      </Modal>
    </>
  );
}
