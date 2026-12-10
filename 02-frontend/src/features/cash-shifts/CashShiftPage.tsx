/**
 * POS-03 (ACCEPTANCE.md, E-bo'lim) — kassa smenasi (X/Z hisobot) sahifasi.
 *
 * Kassir (SOTUVCHI + ADMIN/MENEJER) o'z omboridagi smenani ochadi/yopadi;
 * ADMIN/MENEJER qo'shimcha ravishda to'liq tarixni ko'radi va ochiq qolgan
 * smenani majburan yopishi mumkin (ACCEPTANCE.md "chekka holatlar").
 *
 * ADR-13: if the warehouse has active cash registers, the shift card works
 * per register. Managers must pick one before the shift is even requested;
 * for a seller the caller's own open shift (the backend returns it first when
 * no `cashRegisterId` is given) preselects its register. Without registers
 * nothing changes.
 */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import axios from 'axios';
import { getList } from '@/shared/lib/api';
import { formatDateTime, formatMoney } from '@/shared/lib/format';
import { qk } from '@/shared/lib/queryKeys';
import { CASH_SHIFT_STATUS_LABEL } from '@/shared/types/domain';
import type { Warehouse } from '@/shared/types/domain';
import { can, isManager, useAuth } from '@/features/auth/auth.store';
import { useCashRegisters } from '@/features/cash-registers/cash-registers.api';
import {
  Badge, Breadcrumb, Button, Card, CardBody, CardHeader, EmptyState, Field, Input, LoadingBlock,
  Num, PageHeader, Select, Table, TableWrap,
} from '@/shared/ui';
import {
  useCashShifts, useCloseCashShift, useCurrentCashShift, useForceCloseCashShift, useOpenCashShift,
} from './cash-shifts.api';

export default function CashShiftPage() {
  const user = useAuth((s) => s.user);
  const canViewCurrent = can(user, 'cash_shifts.current.read');
  const canOpen = can(user, 'cash_shifts.open');
  const canClose = can(user, 'cash_shifts.close');
  const canForceClose = can(user, 'cash_shifts.force_close');
  const canSeeHistory = can(user, 'cash_shifts.read');

  const [warehouseId, setWarehouseId] = useState<number | ''>('');
  const [registerId, setRegisterId] = useState<number | ''>('');
  const [startingCash, setStartingCash] = useState(0);
  const [actualCash, setActualCash] = useState(0);

  const warehousesQuery = useQuery({
    queryKey: qk.warehouses.list({ limit: 200 }),
    queryFn: () => getList<Warehouse>('/warehouses', { limit: 200 }),
    enabled: can(user, 'warehouses.read'),
  });
  const warehouses = warehousesQuery.data?.data ?? [];
  const effectiveWarehouseId = warehouseId !== '' ? warehouseId : warehouses[0]?.id ?? '';

  const registersEnabled = canViewCurrent && can(user, 'cash_registers.read') && effectiveWarehouseId !== '';
  const registersQuery = useCashRegisters(
    { warehouseId: effectiveWarehouseId === '' ? undefined : effectiveWarehouseId },
    registersEnabled,
  );
  const registersResolved = !registersEnabled || registersQuery.isSuccess || registersQuery.isError;
  const activeRegisters = (registersQuery.data ?? []).filter((r) => r.is_active);
  const needsRegister = activeRegisters.length > 0;
  const isActiveRegister = (id: number | '' | null | undefined): id is number =>
    typeof id === 'number' && activeRegisters.some((r) => r.id === id);

  // Without registers this is the shift card itself; with registers it only
  // finds a seller's own open shift. Managers get no request until they pick.
  const plainQuery = useCurrentCashShift(
    canViewCurrent && registersResolved && (!needsRegister || !isManager(user)) ? effectiveWarehouseId : '',
  );
  const ownShift = needsRegister && plainQuery.data?.opened_by === user?.id ? plainQuery.data : undefined;
  const selectedRegisterId = isActiveRegister(registerId)
    ? registerId
    : isActiveRegister(ownShift?.cash_register_id) ? ownShift.cash_register_id : '';

  const registerQuery = useCurrentCashShift(
    needsRegister && selectedRegisterId !== '' ? effectiveWarehouseId : '',
    selectedRegisterId === '' ? undefined : selectedRegisterId,
  );
  const currentQuery = needsRegister ? registerQuery : plainQuery;
  const mustPickRegister = needsRegister && selectedRegisterId === '';
  const openShift = useOpenCashShift();
  const closeShift = useCloseCashShift();
  const forceClose = useForceCloseCashShift();
  // UX-2-FIX (🔵 item 5) — without `cash_shifts.read` this request is not sent
  // at all.
  const historyQuery = useCashShifts({ limit: 20 }, canSeeHistory);

  const notFound = axios.isAxiosError(currentQuery.error) && currentQuery.error.response?.status === 404;
  const current = currentQuery.data;
  // Mirrors the backend: only ADMIN/MENEJER may close a shift somebody else opened.
  const mayCloseCurrent = canClose && (isManager(user) || current?.opened_by === user?.id);

  function handleOpen() {
    if (!effectiveWarehouseId || mustPickRegister) return;
    openShift.mutate(
      {
        warehouse_id: effectiveWarehouseId,
        starting_cash: startingCash,
        ...(needsRegister && selectedRegisterId !== '' ? { cash_register_id: selectedRegisterId } : {}),
      },
      { onSuccess: () => setStartingCash(0) },
    );
  }

  function handleClose() {
    if (!current) return;
    closeShift.mutate({ id: current.id, actual_cash: actualCash }, { onSuccess: () => setActualCash(0) });
  }

  return (
    <>
      <Breadcrumb items={[{ label: 'Bosh sahifa', to: '/' }, { label: 'Kassa smenasi' }]} />
      <PageHeader title="Kassa smenasi" subtitle="Smena ochish/yopish — X/Z hisobot" />

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_372px] gap-5">
        {canViewCurrent ? (
          <Card>
            <CardHeader title="Joriy smena" />
            <CardBody className="col gap-4">
              <Field label="Ombor">
                <Select
                  value={effectiveWarehouseId}
                  onChange={(e) => {
                    setWarehouseId(Number(e.target.value));
                    setRegisterId('');
                  }}
                >
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>{w.name}</option>
                  ))}
                </Select>
              </Field>

              {needsRegister ? (
                <Field label="Kassa" htmlFor="shift-register">
                  <Select
                    id="shift-register"
                    value={selectedRegisterId}
                    onChange={(e) => setRegisterId(e.target.value ? Number(e.target.value) : '')}
                  >
                    <option value="">Kassani tanlang</option>
                    {activeRegisters.map((r) => (
                      <option key={r.id} value={r.id}>{r.name}</option>
                    ))}
                  </Select>
                </Field>
              ) : null}

              {warehousesQuery.isLoading || registersQuery.isLoading || plainQuery.isLoading
                || (effectiveWarehouseId !== '' && currentQuery.isLoading) ? (
                <LoadingBlock label="Yuklanmoqda..." />
              ) : mustPickRegister ? (
                <EmptyState
                  title="Kassani tanlang"
                  description="Bu omborda kassalar bor: smenani ko'rish, ochish yoki yopish uchun avval kassani tanlang."
                />
              ) : notFound || !current ? (
                <div className="col gap-3">
                  <EmptyState
                    // Non-managers only ever get their own shift from the API, so a
                    // colleague's open shift in this warehouse still reads as "none".
                    title={isManager(user) ? "Ochiq smena yo'q" : "Sizning ochiq smenangiz yo'q"}
                    description={
                      isManager(user)
                        ? "Ishni boshlash uchun smenani ochib, boshlang'ich naqd summasini kiriting."
                        : "Ishni boshlash uchun smenani ochib, boshlang'ich naqd summasini kiriting. Bu omborda boshqa kassir smenasi ochiq bo'lsa, uni menejer yopadi."
                    }
                  />
                  {canOpen ? (
                    <>
                      <Field label="Boshlang'ich naqd summa">
                        <Input
                          type="number"
                          min={0}
                          value={startingCash}
                          onChange={(e) => setStartingCash(Math.max(0, Number(e.target.value) || 0))}
                          suffix="so'm"
                        />
                      </Field>
                      <Button variant="primary" loading={openShift.isPending} onClick={handleOpen}>
                        Smenani ochish
                      </Button>
                    </>
                  ) : null}
                </div>
              ) : (
                <div className="col gap-3">
                  <div className="row items-center justify-between">
                    <span className="t-small muted">Holat</span>
                    <Badge className={current.status === 'OCHIQ' ? 'badge--yangi' : 'badge--tolangan'}>
                      {CASH_SHIFT_STATUS_LABEL[current.status]}
                    </Badge>
                  </div>
                  {current.cash_register ? (
                    <div className="row items-center justify-between">
                      <span className="t-small muted">Kassa</span>
                      <span className="t-small strong">{current.cash_register.name}</span>
                    </div>
                  ) : null}
                  <div className="row items-center justify-between">
                    <span className="t-small muted">Ochilgan</span>
                    <span className="t-small strong">{formatDateTime(current.opened_at)}</span>
                  </div>
                  <div className="row items-center justify-between">
                    <span className="t-small muted">Boshlang'ich summa</span>
                    <Num>{formatMoney(current.starting_cash)}</Num>
                  </div>
                  <div className="row items-center justify-between">
                    <span className="t-small muted">Kutilgan naqd (X-hisobot)</span>
                    <span className="t-h3">{formatMoney(current.expected_cash ?? current.starting_cash)}</span>
                  </div>

                  {mayCloseCurrent ? (
                    <>
                      <Field label="Haqiqiy naqd summa (sanab chiqilgan)">
                        <Input
                          type="number"
                          min={0}
                          value={actualCash}
                          onChange={(e) => setActualCash(Math.max(0, Number(e.target.value) || 0))}
                          suffix="so'm"
                        />
                      </Field>
                      <Button variant="danger" loading={closeShift.isPending} onClick={handleClose}>
                        Smenani yopish (Z-hisobot)
                      </Button>
                    </>
                  ) : null}

                  {canForceClose ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      loading={forceClose.isPending}
                      onClick={() => {
                        if (!current) return;
                        forceClose.mutate(current.id);
                      }}
                    >
                      Majburan yopish (boshqa kassirning smenasi)
                    </Button>
                  ) : null}
                </div>
              )}
            </CardBody>
          </Card>
        ) : null}

        {canSeeHistory ? (
          <Card>
            <CardHeader title="Smenalar tarixi" />
            <CardBody>
              {(historyQuery.data?.data.length ?? 0) === 0 ? (
                <EmptyState title="Tarix bo'sh" description="Hali birorta smena yopilmagan." />
              ) : (
                /* UX-2-FIX (🟡 4-band) — `TableWrap` 768px'da jadvalni sahifa
                   emas, shu konteyner ICHIDA aylantiradi (`OrderDetailPage.tsx`
                   bilan bir xil naqsh). */
                <TableWrap>
                <Table>
                  <thead>
                    <tr>
                      <th>Ombor</th>
                      <th>Holat</th>
                      <th className="table__num">Farq</th>
                    </tr>
                  </thead>
                  <tbody>
                    {historyQuery.data?.data.map((s) => (
                      <tr key={s.id}>
                        <td>{s.warehouse?.name ?? '—'}</td>
                        <td>
                          <Badge className={s.status === 'OCHIQ' ? 'badge--yangi' : 'badge--tolangan'}>
                            {CASH_SHIFT_STATUS_LABEL[s.status]}
                          </Badge>
                          {s.is_forced ? <span className="t-caption muted"> (tasdiqlanmagan)</span> : null}
                        </td>
                        <td className="table__num">
                          {s.difference === null || s.difference === undefined ? (
                            '—'
                          ) : (
                            <Num tone={s.difference < 0 ? 'danger' : s.difference > 0 ? 'success' : undefined}>
                              {formatMoney(s.difference)}
                            </Num>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
                </TableWrap>
              )}
            </CardBody>
          </Card>
        ) : null}
      </div>
    </>
  );
}
