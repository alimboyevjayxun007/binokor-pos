/**
 * ADR-13 — "Kassa apparatlari": registers per warehouse with their receipt
 * printer, paper width and fiscal numbers, plus the store requisites card.
 * Registers are never deleted, only deactivated. Only `cash_registers.manage`
 * (ADMIN by default) creates, edits and sends a test receipt.
 */
import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { Pencil, Plus } from 'lucide-react';
import { useForm, useWatch } from 'react-hook-form';
import { getList } from '@/shared/lib/api';
import { qk } from '@/shared/lib/queryKeys';
import { can, useAuth } from '@/features/auth/auth.store';
import {
  Badge, Breadcrumb, Button, Card, CardBody, CardHeader, ConfirmModal, EmptyState, ErrorBlock, Field, Input,
  Modal, PageHeader, RowActions, Select, Switch, Table, TableSkeleton, TableToolbar, TableWrap,
} from '@/shared/ui';
import { PAPER_WIDTHS, PRINTER_CONNECTIONS, PRINTER_CONNECTION_LABEL } from '@/shared/types/domain';
import type { CashRegister, PaperWidth, Warehouse } from '@/shared/types/domain';
import {
  useCashRegisters, useCreateCashRegister, useTestPrint, useUpdateCashRegister,
  type CashRegisterPayload,
} from './cash-registers.api';
import { cashRegisterSchema, type RegisterForm } from './cash-registers.schemas';
import { DEFAULT_PRINTER_PORT, printerConnectionText } from './printer';
import { StoreRequisitesCard } from './StoreRequisitesCard';

const EMPTY_FORM: RegisterForm = {
  warehouse_id: '', name: '', printer_connection: 'BROWSER', printer_host: '', printer_port: '',
  printer_name: '', paper_width: '80', serial_number: '', fiscal_module_number: '',
};

const orNull = (v: string) => (v.trim() ? v.trim() : null);

/** Only the fields of the chosen connection are sent; the others are cleared. */
function toPayload(v: RegisterForm): CashRegisterPayload {
  const network = v.printer_connection === 'NETWORK';
  return {
    name: v.name.trim(),
    printer_connection: v.printer_connection,
    printer_host: network ? v.printer_host.trim() : null,
    printer_port: network ? Number(v.printer_port) : null,
    printer_name: v.printer_connection === 'USB' ? v.printer_name.trim() : null,
    paper_width: Number(v.paper_width) as PaperWidth,
    serial_number: orNull(v.serial_number),
    fiscal_module_number: orNull(v.fiscal_module_number),
  };
}

export default function CashRegistersPage() {
  const user = useAuth((s) => s.user);
  const canManage = can(user, 'cash_registers.manage');

  const [warehouseFilter, setWarehouseFilter] = useState<number | ''>('');
  const [includeInactive, setIncludeInactive] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CashRegister | null>(null);
  const [deactivating, setDeactivating] = useState<CashRegister | null>(null);

  const warehousesQuery = useQuery({
    queryKey: qk.warehouses.list({ limit: 200 }),
    queryFn: () => getList<Warehouse>('/warehouses', { limit: 200 }),
    enabled: can(user, 'warehouses.read'),
  });
  const warehouses = warehousesQuery.data?.data ?? [];
  const warehouseName = (id: number) => warehouses.find((w) => w.id === id)?.name ?? `#${id}`;

  const registersQuery = useCashRegisters({
    warehouseId: warehouseFilter === '' ? undefined : warehouseFilter,
    includeInactive,
  });
  const registers = registersQuery.data ?? [];

  const createMutation = useCreateCashRegister();
  const updateMutation = useUpdateCashRegister();
  const testPrint = useTestPrint();

  const form = useForm<RegisterForm>({ resolver: zodResolver(cashRegisterSchema), defaultValues: EMPTY_FORM });
  const { errors } = form.formState;
  const connection = useWatch({ control: form.control, name: 'printer_connection' });

  function openCreate() {
    setEditing(null);
    form.reset({ ...EMPTY_FORM, warehouse_id: warehouseFilter === '' ? '' : String(warehouseFilter) });
    setModalOpen(true);
  }

  function openEdit(register: CashRegister) {
    setEditing(register);
    form.reset({
      warehouse_id: String(register.warehouse_id),
      name: register.name,
      printer_connection: register.printer_connection,
      printer_host: register.printer_host ?? '',
      printer_port: register.printer_port ? String(register.printer_port) : '',
      printer_name: register.printer_name ?? '',
      paper_width: String(register.paper_width) as RegisterForm['paper_width'],
      serial_number: register.serial_number ?? '',
      fiscal_module_number: register.fiscal_module_number ?? '',
    });
    setModalOpen(true);
  }

  function closeModal() {
    setModalOpen(false);
    setEditing(null);
  }

  const connectionField = form.register('printer_connection');

  const onSubmit = form.handleSubmit((values) => {
    const payload = toPayload(values);
    if (editing) {
      updateMutation.mutate({ id: editing.id, body: payload }, { onSuccess: closeModal });
    } else {
      createMutation.mutate({ ...payload, warehouse_id: Number(values.warehouse_id) }, { onSuccess: closeModal });
    }
  });

  function setActive(register: CashRegister, isActive: boolean) {
    updateMutation.mutate(
      { id: register.id, body: { is_active: isActive } },
      { onSettled: () => setDeactivating(null) },
    );
  }

  const saving = createMutation.isPending || updateMutation.isPending;
  const columns = canManage ? 8 : 7;

  return (
    <>
      <Breadcrumb items={[{ label: 'Bosh sahifa', to: '/' }, { label: 'Kassa apparatlari' }]} />
      <PageHeader
        title="Kassa apparatlari"
        subtitle="Har bir ombordagi kassalar, chek printeri va fiskal rekvizitlar"
        actions={canManage ? (
          <Button variant="primary" icon={<Plus size={18} />} onClick={openCreate}>Yangi kassa</Button>
        ) : undefined}
      />

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_372px] gap-5 items-start">
        <div className="flex flex-col gap-5 min-w-0">
          <TableToolbar
            filters={
              <>
                <Select
                  aria-label="Ombor bo'yicha filtr"
                  value={warehouseFilter}
                  onChange={(e) => setWarehouseFilter(e.target.value ? Number(e.target.value) : '')}
                >
                  <option value="">Barcha omborlar</option>
                  {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </Select>
                <Switch
                  label="Nofaollarni ko'rsatish"
                  checked={includeInactive}
                  onChange={(e) => setIncludeInactive(e.target.checked)}
                />
              </>
            }
          />

          {registersQuery.isError ? (
            <ErrorBlock message="Kassalarni yuklab bo'lmadi." onRetry={() => registersQuery.refetch()} />
          ) : !registersQuery.isLoading && registers.length === 0 ? (
            <EmptyState
              title="Kassalar yo'q"
              description="Omborda kassa bo'lmasa, smena kassasiz ochiladi va chek brauzer orqali chiqadi."
              action={canManage ? (
                <Button variant="primary" icon={<Plus size={18} />} onClick={openCreate}>Yangi kassa</Button>
              ) : undefined}
            />
          ) : (
            <TableWrap>
              <Table>
                <thead>
                  <tr>
                    <th>Nomi</th>
                    <th>Ombor</th>
                    <th>Ulanish</th>
                    <th>Qog'oz</th>
                    <th>Zavod raqami</th>
                    <th>Fiskal modul raqami</th>
                    <th>Holat</th>
                    {canManage ? <th aria-label="Amallar" /> : null}
                  </tr>
                </thead>
                {registersQuery.isLoading ? (
                  <TableSkeleton rows={4} cols={columns} />
                ) : (
                  <tbody>
                    {registers.map((r) => (
                      <tr key={r.id}>
                        <td className="strong">{r.name}</td>
                        <td>{r.warehouse?.name ?? warehouseName(r.warehouse_id)}</td>
                        <td>{printerConnectionText(r)}</td>
                        <td>{r.paper_width} mm</td>
                        <td>{r.serial_number ?? <span className="muted">—</span>}</td>
                        <td>{r.fiscal_module_number ?? <span className="muted">—</span>}</td>
                        <td>
                          <Badge className={r.is_active ? 'badge--tolangan' : 'badge--bekor'}>
                            {r.is_active ? 'Faol' : 'Nofaol'}
                          </Badge>
                        </td>
                        {canManage ? (
                          <td>
                            <RowActions>
                              {r.printer_connection === 'NETWORK' && r.is_active ? (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  loading={testPrint.isPending && testPrint.variables === r.id}
                                  onClick={() => testPrint.mutate(r.id)}
                                >
                                  Sinov cheki
                                </Button>
                              ) : null}
                              <button type="button" className="icon-btn" aria-label="Tahrirlash" onClick={() => openEdit(r)}>
                                <Pencil size={16} />
                              </button>
                              {r.is_active ? (
                                <Button size="sm" variant="ghost" onClick={() => setDeactivating(r)}>Nofaol qilish</Button>
                              ) : (
                                <Button size="sm" variant="ghost" onClick={() => setActive(r, true)}>Faollashtirish</Button>
                              )}
                            </RowActions>
                          </td>
                        ) : null}
                      </tr>
                    ))}
                  </tbody>
                )}
              </Table>
            </TableWrap>
          )}
        </div>

        <div className="flex flex-col gap-5">
          <StoreRequisitesCard />
          <Card>
            <CardHeader title="Tarmoq printerini ulash" />
            <CardBody className="col gap-2">
              <p className="t-small">
                Tarmoq chek printerlari odatda <strong>9100</strong> portini tinglaydi (RAW / JetDirect).
              </p>
              <p className="t-small muted">
                Printerning IP manzilini bilish uchun o'z-o'zini sinash chekini chiqaring: printerni
                o'chirib, FEED tugmasini bosib turgan holda yoqing.
              </p>
            </CardBody>
          </Card>
        </div>
      </div>

      <Modal
        open={modalOpen}
        onClose={closeModal}
        title={editing ? 'Kassani tahrirlash' : "Yangi kassa qo'shish"}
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
        <form className="flex flex-col gap-4" onSubmit={onSubmit} noValidate>
          <Field label="Ombor" htmlFor="cr-warehouse" error={errors.warehouse_id?.message}>
            <Select id="cr-warehouse" disabled={!!editing} invalid={!!errors.warehouse_id} {...form.register('warehouse_id')}>
              <option value="">Omborni tanlang</option>
              {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </Select>
          </Field>
          <Field label="Kassa nomi" htmlFor="cr-name" error={errors.name?.message}>
            <Input id="cr-name" placeholder="Kassa 1" invalid={!!errors.name} {...form.register('name')} />
          </Field>
          <Field label="Printer ulanishi" htmlFor="cr-connection">
            <Select
              id="cr-connection"
              {...connectionField}
              onChange={(e) => {
                void connectionField.onChange(e);
                if (e.target.value === 'NETWORK' && !form.getValues('printer_port')) {
                  form.setValue('printer_port', String(DEFAULT_PRINTER_PORT));
                }
              }}
            >
              {PRINTER_CONNECTIONS.map((c) => <option key={c} value={c}>{PRINTER_CONNECTION_LABEL[c]}</option>)}
            </Select>
          </Field>
          {connection === 'NETWORK' ? (
            <div className="grid grid-cols-[1fr_120px] gap-3">
              <Field label="Printer IP manzili" htmlFor="cr-host" error={errors.printer_host?.message}>
                <Input id="cr-host" placeholder="192.168.1.200" invalid={!!errors.printer_host} {...form.register('printer_host')} />
              </Field>
              <Field label="Port" htmlFor="cr-port" error={errors.printer_port?.message} hint="9100–9109, odatda 9100">
                <Input id="cr-port" inputMode="numeric" invalid={!!errors.printer_port} {...form.register('printer_port')} />
              </Field>
            </div>
          ) : null}
          {connection === 'USB' ? (
            <Field label="Printer nomi (tizimdagi)" htmlFor="cr-printer-name" error={errors.printer_name?.message} hint="Masalan XP_Q260 — kompyuterdagi printer nomi">
              <Input id="cr-printer-name" invalid={!!errors.printer_name} {...form.register('printer_name')} />
            </Field>
          ) : null}
          <Field label="Qog'oz kengligi" htmlFor="cr-paper">
            <Select id="cr-paper" {...form.register('paper_width')}>
              {PAPER_WIDTHS.map((w) => <option key={w} value={w}>{w} mm</option>)}
            </Select>
          </Field>
          <Field label="Kassa zavod raqami" htmlFor="cr-serial" optional error={errors.serial_number?.message}>
            <Input id="cr-serial" {...form.register('serial_number')} />
          </Field>
          <Field label="Fiskal modul raqami" htmlFor="cr-fiscal" optional error={errors.fiscal_module_number?.message}>
            <Input id="cr-fiscal" {...form.register('fiscal_module_number')} />
          </Field>
        </form>
      </Modal>

      <ConfirmModal
        open={!!deactivating}
        onClose={() => setDeactivating(null)}
        onConfirm={() => deactivating && setActive(deactivating, false)}
        title="Kassani nofaol qilish"
        description={`"${deactivating?.name}" kassasida yangi smena ochib bo'lmaydi. Keyin uni qayta faollashtirish mumkin.`}
        confirmLabel="Nofaol qilish"
        loading={updateMutation.isPending}
      />
    </>
  );
}
