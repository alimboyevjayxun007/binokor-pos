/**
 * RET-05 — ta'minotchi tafsiloti: qarz (debt), fakturalar ro'yxati, to'lov
 * va akt sverka (statement). `OrderDetailPage.tsx` dagi 2-ustunli joylashuv
 * va "To'lov qo'shish" naqshiga tayangan.
 *
 * Marshrut `suppliers.read` ruxsati ostida (`router.tsx`); fakturalar, akt
 * sverka va to'lov o'z ruxsatlari bilan alohida ochiladi.
 */
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { Plus } from 'lucide-react';
import {
  Badge, Breadcrumb, Button, Card, CardHeader, EmptyState, ErrorBlock, Field, Input,
  LoadingBlock, Modal, Num, PageHeader, Table, TableWrap, Textarea, toast,
} from '@/shared/ui';
import { apiErrorMessage, getItem, getList, postItem } from '@/shared/lib/api';
import { formatDate, formatMoney } from '@/shared/lib/format';
import { qk } from '@/shared/lib/queryKeys';
import {
  SUPPLY_STATUS_BADGE, SUPPLY_STATUS_LABEL,
} from '@/shared/types/domain';
import type { Supplier, Supply, SupplierStatement } from '@/shared/types/domain';
import { NewSupplyForm } from './NewSupplyForm';
import { can, useAuth } from '@/features/auth/auth.store';

export default function SupplierDetailPage() {
  const { id } = useParams<{ id: string }>();
  const supplierId = Number(id);
  const qc = useQueryClient();
  const user = useAuth((s) => s.user);
  const canManageSupplies = can(user, 'supplies.manage');
  const canViewStatement = can(user, 'suppliers.statement.read');
  const canPay = can(user, 'suppliers.payments.create');

  const [supplyModalOpen, setSupplyModalOpen] = useState(false);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState(0);
  const [paymentNote, setPaymentNote] = useState('');

  const supplierQuery = useQuery({
    queryKey: qk.suppliers.one(supplierId),
    queryFn: () => getItem<Supplier>(`/suppliers/${supplierId}`),
    enabled: Number.isFinite(supplierId),
  });

  const suppliesQuery = useQuery({
    queryKey: qk.supplies.list({ supplierId, limit: 50 }),
    queryFn: () => getList<Supply>('/supplies', { supplierId, limit: 50 }),
    enabled: canManageSupplies && Number.isFinite(supplierId),
  });

  const statementQuery = useQuery({
    queryKey: qk.suppliers.statement(supplierId),
    queryFn: () => getItem<SupplierStatement>(`/suppliers/${supplierId}/statement`),
    enabled: canViewStatement && Number.isFinite(supplierId),
  });

  const addPayment = useMutation({
    mutationFn: (body: { amount: number; note?: string }) =>
      postItem<Supplier>(`/suppliers/${supplierId}/payments`, body),
    onSuccess: () => {
      toast.success("To'lov qayd etildi");
      setPaymentModalOpen(false);
      setPaymentAmount(0);
      setPaymentNote('');
      void qc.invalidateQueries({ queryKey: qk.suppliers.one(supplierId) });
      void qc.invalidateQueries({ queryKey: qk.suppliers.all() });
      void qc.invalidateQueries({ queryKey: qk.supplies.all() });
      void qc.invalidateQueries({ queryKey: qk.suppliers.statement(supplierId) });
    },
    onError: (err: unknown) => toast.error(apiErrorMessage(err)),
  });

  if (supplierQuery.isLoading) {
    return (
      <>
        <Breadcrumb items={[{ label: 'Bosh sahifa', to: '/' }, { label: 'Yetkazib beruvchilar', to: '/suppliers' }, { label: '...' }]} />
        <LoadingBlock label="Ta'minotchi yuklanmoqda..." />
      </>
    );
  }

  if (supplierQuery.isError || !supplierQuery.data) {
    const status = axios.isAxiosError(supplierQuery.error) ? supplierQuery.error.response?.status : undefined;
    return (
      <>
        <Breadcrumb items={[{ label: 'Bosh sahifa', to: '/' }, { label: 'Yetkazib beruvchilar', to: '/suppliers' }, { label: '...' }]} />
        {status === 404 ? (
          <EmptyState
            title="Ta'minotchi topilmadi"
            description="Bu yetkazib beruvchi mavjud emas yoki o'chirilgan."
            action={<Link to="/suppliers"><Button variant="secondary">Ro'yxatga qaytish</Button></Link>}
          />
        ) : (
          <ErrorBlock message={apiErrorMessage(supplierQuery.error)} onRetry={() => supplierQuery.refetch()} />
        )}
      </>
    );
  }

  const supplier = supplierQuery.data;
  const debt = supplier.debt ?? 0;
  const supplyRows = suppliesQuery.data?.data ?? [];

  function handleAddPayment() {
    if (paymentAmount <= 0) { toast.error("To'lov summasi noldan katta bo'lishi kerak"); return; }
    addPayment.mutate({ amount: paymentAmount, note: paymentNote.trim() || undefined });
  }

  return (
    <>
      <Breadcrumb items={[{ label: 'Bosh sahifa', to: '/' }, { label: 'Yetkazib beruvchilar', to: '/suppliers' }, { label: supplier.name }]} />

      <PageHeader
        title={supplier.name}
        subtitle={`${supplier.contact_person ?? '—'} · ${supplier.phone ?? '—'}`}
        actions={
          <>
            {canManageSupplies ? (
              <Button variant="secondary" icon={<Plus size={16} />} onClick={() => setSupplyModalOpen(true)}>
                Yangi faktura
              </Button>
            ) : null}
            {canPay && debt > 0 ? (
              <Button variant="primary" onClick={() => { setPaymentAmount(debt); setPaymentModalOpen(true); }}>
                To'lov qilish
              </Button>
            ) : null}
          </>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-5">
        <div className="flex flex-col gap-5">
          {canManageSupplies ? (
            <Card>
              <CardHeader title="Fakturalar" />
              {supplyRows.length === 0 ? (
                <EmptyState title="Faktura yo'q" description="Bu ta'minotchi uchun hali faktura kiritilmagan." />
              ) : (
                <TableWrap>
                <Table>
                  <thead>
                    <tr>
                      <th>Faktura</th>
                      <th>Sana</th>
                      <th>Ombor</th>
                      <th className="table__num">Summa</th>
                      <th className="table__num">To'langan</th>
                      <th>Holat</th>
                    </tr>
                  </thead>
                  <tbody>
                    {supplyRows.map((s) => (
                      <tr key={s.id}>
                        <td>{s.invoice_number}</td>
                        <td>{formatDate(s.created_at)}</td>
                        <td>{s.warehouse?.name ?? '—'}</td>
                        <td className="table__num"><Num>{formatMoney(s.total_amount)}</Num></td>
                        <td className="table__num"><Num tone="success">{formatMoney(s.paid_amount)}</Num></td>
                        <td><Badge className={SUPPLY_STATUS_BADGE[s.status]}>{SUPPLY_STATUS_LABEL[s.status]}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
                </TableWrap>
              )}
            </Card>
          ) : null}

          {canViewStatement ? (
            <Card>
              <CardHeader title="Akt sverka" />
              {!statementQuery.data || statementQuery.data.lines.length === 0 ? (
                <EmptyState title="Harakat yo'q" description="Bu ta'minotchi bo'yicha hali faktura/to'lov yo'q." />
              ) : (
                <TableWrap>
                <Table>
                  <thead>
                    <tr>
                      <th>Sana</th>
                      <th>Tur</th>
                      <th>Izoh</th>
                      <th className="table__num">Summa</th>
                      <th className="table__num">Qoldiq</th>
                    </tr>
                  </thead>
                  <tbody>
                    {statementQuery.data.lines.map((line, i) => (
                      <tr key={i}>
                        <td>{formatDate(line.date)}</td>
                        <td>{line.type === 'FAKTURA' ? 'Faktura' : "To'lov"}</td>
                        <td className="truncate">{line.reference}</td>
                        <td className="table__num">
                          <Num tone={line.amount >= 0 ? 'danger' : 'success'}>
                            {`${line.amount >= 0 ? '+' : ''}${formatMoney(line.amount)}`}
                          </Num>
                        </td>
                        <td className="table__num"><Num>{formatMoney(line.balance)}</Num></td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
                </TableWrap>
              )}
            </Card>
          ) : null}
        </div>

        <div className="flex flex-col gap-5">
          <Card>
            <CardHeader title="Qarz holati" />
            <div className="flex flex-col gap-3 p-4">
              <div className="flex items-center justify-between">
                <span className="t-small muted">Umumiy qarz</span>
                <span className="t-h2" style={{ color: debt > 0 ? 'var(--danger-500)' : 'var(--success-500)' }}>
                  {formatMoney(debt)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="t-small muted">Mahsulotlar</span>
                <span className="t-small strong">{supplier.product_count ?? 0} ta</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="t-small muted">Email</span>
                <span className="t-small">{supplier.email ?? '—'}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="t-small muted">INN</span>
                <span className="t-small">{supplier.inn ?? '—'}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="t-small muted">Manzil</span>
                <span className="t-small">{supplier.address ?? '—'}</span>
              </div>
            </div>
          </Card>
        </div>
      </div>

      <Modal open={supplyModalOpen} onClose={() => setSupplyModalOpen(false)} title="Yangi faktura" size="lg">
        <NewSupplyForm supplierId={supplierId} onDone={() => setSupplyModalOpen(false)} />
      </Modal>

      <Modal
        open={paymentModalOpen}
        onClose={() => setPaymentModalOpen(false)}
        title="To'lov qilish"
        footer={
          <>
            <Button variant="secondary" onClick={() => setPaymentModalOpen(false)}>Bekor qilish</Button>
            <Button variant="primary" loading={addPayment.isPending} onClick={handleAddPayment}>Saqlash</Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Field label="Summa" hint={`Joriy qarz: ${formatMoney(debt)}`}>
            <Input
              type="number"
              min={0}
              value={paymentAmount}
              onChange={(e) => setPaymentAmount(Math.max(0, Number(e.target.value) || 0))}
              suffix="so'm"
            />
          </Field>
          <Field label="Izoh" optional>
            <Textarea value={paymentNote} onChange={(e) => setPaymentNote(e.target.value)} rows={3} />
          </Field>
        </div>
      </Modal>
    </>
  );
}
