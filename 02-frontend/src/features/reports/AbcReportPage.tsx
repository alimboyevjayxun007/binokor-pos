import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import {
  Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import {
  Badge, Breadcrumb, Button, Card, CardHeader, EmptyState, ErrorBlock, Field, Input,
  LoadingBlock, Num, PageHeader, Select, StatBox, Table, toast,
} from '@/shared/ui';
import { getList } from '@/shared/lib/api';
import { csvFileName, downloadCsv } from '@/shared/lib/csv';
import { formatDate, formatMoney, formatMoneyShort, formatNumber, toInputDate } from '@/shared/lib/format';
import { qk } from '@/shared/lib/queryKeys';
import type { Warehouse } from '@/shared/types/domain';
import { can, useAuth } from '@/features/auth/auth.store';
import {
  useAbcReport, type AbcClass, type AbcDimension, type AbcMetric, type AbcParams,
} from './abc.api';
import { abcCsvColumns, DIMENSION_LABEL, METRIC_LABEL, validShares } from './abc.util';

const CLASSES: AbcClass[] = ['A', 'B', 'C'];
const CLASS_BADGE: Record<AbcClass, string> = { A: 'badge--abc-a', B: 'badge--abc-b', C: 'badge--abc-c' };
/** Bars beyond this make the Pareto chart unreadable; the table shows everything. */
const CHART_LIMIT = 30;

interface Draft {
  from: string;
  to: string;
  dimension: AbcDimension;
  metric: AbcMetric;
  aShare: string;
  bShare: string;
  warehouseId: string;
}

function defaultDraft(): Draft {
  const to = new Date();
  const from = new Date(to);
  from.setDate(from.getDate() - 90);
  return {
    from: toInputDate(from), to: toInputDate(to), dimension: 'product', metric: 'revenue',
    aShare: '80', bShare: '95', warehouseId: '',
  };
}

function toParams(d: Draft): AbcParams {
  return {
    dimension: d.dimension, metric: d.metric, from: d.from, to: d.to,
    aShare: Number(d.aShare), bShare: Number(d.bShare), warehouseId: d.warehouseId || undefined,
  };
}

const formatValue = (metric: AbcMetric, value: number) =>
  metric === 'quantity' ? formatNumber(value, 3).replace(/(,\d*?)0+$/, '$1').replace(/,$/, '') : formatMoney(value);

export default function AbcReportPage() {
  const user = useAuth((s) => s.user);
  // Cost analysis needs `reports.stock`, customers need `customers.read` (backend returns 403 otherwise).
  const canProfit = can(user, 'reports.stock');
  const canCustomer = can(user, 'customers.read');

  const [draft, setDraft] = useState<Draft>(defaultDraft);
  const [applied, setApplied] = useState<AbcParams>(() => toParams(defaultDraft()));

  const sharesOk = validShares(Number(draft.aShare), Number(draft.bShare));
  const datesOk = !!draft.from && !!draft.to && draft.from <= draft.to;

  const { data, isLoading, isError, isPlaceholderData, refetch } = useAbcReport(applied);

  const { data: warehouses } = useQuery({
    queryKey: qk.warehouses.list({ limit: 100 }),
    queryFn: () => getList<Warehouse>('/warehouses', { limit: 100 }),
    enabled: can(user, 'warehouses.read'),
  });

  const rows = useMemo(() => (data?.items ?? []).map((item, i) => ({ ...item, rank: i + 1 })), [data]);
  const chartData = useMemo(() => rows.slice(0, CHART_LIMIT), [rows]);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((prev) => ({ ...prev, [key]: value }));

  const handleApply = () => {
    if (!sharesOk || !datesOk) return;
    setApplied(toParams(draft));
  };

  const handleReset = () => {
    const fresh = defaultDraft();
    setDraft(fresh);
    setApplied(toParams(fresh));
  };

  const handleExport = () => {
    if (!data || rows.length === 0) {
      toast.info("Eksport qilish uchun ma'lumot yo'q");
      return;
    }
    downloadCsv(csvFileName(`abc-tahlil-${data.dimension}`), rows, abcCsvColumns(data.dimension, data.metric));
  };

  const metric = data?.metric ?? applied.metric;

  return (
    <>
      <Breadcrumb items={[{ label: 'Bosh sahifa', to: '/' }, { label: 'Hisobotlar', to: '/reports' }, { label: 'ABC tahlil' }]} />

      <PageHeader
        title="ABC tahlil"
        subtitle={`${formatDate(applied.from)} — ${formatDate(applied.to)} oralig'idagi Pareto tahlili`}
        actions={
          <Button
            variant="secondary"
            icon={<Download size={16} />}
            onClick={handleExport}
            disabled={!data || rows.length === 0}
          >
            CSV yuklab olish
          </Button>
        }
      />

      <div className="flex flex-col gap-5">
        <Card>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Sanadan" htmlFor="abc-from">
              <Input id="abc-from" type="date" value={draft.from} onChange={(e) => set('from', e.target.value)} />
            </Field>
            <Field label="Sanagacha" htmlFor="abc-to">
              <Input id="abc-to" type="date" value={draft.to} onChange={(e) => set('to', e.target.value)} />
            </Field>
            <Field label="Ko'rsatkich" htmlFor="abc-metric">
              <Select id="abc-metric" value={draft.metric} onChange={(e) => set('metric', e.target.value as AbcMetric)}>
                <option value="revenue">Tushum</option>
                {canProfit ? <option value="profit">Foyda</option> : null}
                <option value="quantity">Miqdor</option>
              </Select>
            </Field>
            <Field label="O'lchov" htmlFor="abc-dimension">
              <Select id="abc-dimension" value={draft.dimension} onChange={(e) => set('dimension', e.target.value as AbcDimension)}>
                <option value="product">Mahsulot</option>
                <option value="category">Kategoriya</option>
                {canCustomer ? <option value="customer">Mijoz</option> : null}
              </Select>
            </Field>
            {warehouses ? (
              <Field label="Ombor" htmlFor="abc-warehouse">
                <Select id="abc-warehouse" value={draft.warehouseId} onChange={(e) => set('warehouseId', e.target.value)}>
                  <option value="">Barcha omborlar</option>
                  {warehouses.data.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </Select>
              </Field>
            ) : null}
            <Field label="A chegarasi, %" htmlFor="abc-a">
              <Input id="abc-a" type="number" min={1} max={100} value={draft.aShare} onChange={(e) => set('aShare', e.target.value)} />
            </Field>
            <Field label="B chegarasi, %" htmlFor="abc-b">
              <Input id="abc-b" type="number" min={1} max={100} value={draft.bShare} onChange={(e) => set('bShare', e.target.value)} />
            </Field>
            <div className="flex-1" />
            <Button variant="primary" onClick={handleApply} disabled={!sharesOk || !datesOk}>Qo'llash</Button>
            <Button variant="ghost" onClick={handleReset}>Tozalash</Button>
          </div>
          {!sharesOk ? (
            <p className="t-small mt-2" role="alert" style={{ color: 'var(--danger-500)' }}>
              A chegarasi 0 dan katta va B chegarasidan kichik, B esa 100 dan oshmasligi kerak.
            </p>
          ) : null}
          {!datesOk ? (
            <p className="t-small mt-2" role="alert" style={{ color: 'var(--danger-500)' }}>
              Davr noto'g'ri: boshlanish sanasi tugash sanasidan keyin bo'lmasligi kerak.
            </p>
          ) : null}
        </Card>

        {isLoading ? (
          <LoadingBlock />
        ) : isError || !data ? (
          <ErrorBlock message="ABC tahlilni yuklab bo'lmadi." onRetry={() => refetch()} />
        ) : data.items.length === 0 ? (
          <EmptyState title="Tanlangan davrda ma'lumot topilmadi" />
        ) : (
          <div className="flex flex-col gap-5" style={{ opacity: isPlaceholderData ? 0.6 : 1 }}>
            <div className="grid gap-5" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
              {CLASSES.map((cls) => (
                <div key={cls} data-testid={`abc-summary-${cls}`}>
                  <StatBox
                    label={`${cls} sinf — ${data.summary[cls].count} ta`}
                    value={data.summary[cls].value}
                    kind={metric === 'quantity' ? 'number' : 'money'}
                    tone={cls === 'A' ? 'success' : cls === 'B' ? 'warning' : 'default'}
                    hint={`${formatNumber(data.summary[cls].share_pct, 1)}%`}
                  />
                </div>
              ))}
              <StatBox
                label={`Jami ${METRIC_LABEL[metric].toLowerCase()}`}
                value={data.total}
                kind={metric === 'quantity' ? 'number' : 'money'}
              />
            </div>

            <Card>
              <CardHeader
                title="Pareto grafigi"
                action={data.items.length > CHART_LIMIT ? <span className="t-small muted">Dastlabki {CHART_LIMIT} ta</span> : undefined}
              />
              <div style={{ height: 300 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke="var(--neutral-200)" />
                    <XAxis dataKey="rank" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: 'var(--text-secondary)' }} />
                    <YAxis
                      yAxisId="value"
                      tickFormatter={(v: number) => (metric === 'quantity' ? formatNumber(v) : formatMoneyShort(v))}
                      tickLine={false}
                      axisLine={false}
                      width={56}
                      tick={{ fontSize: 12, fill: 'var(--text-secondary)' }}
                    />
                    <YAxis
                      yAxisId="pct"
                      orientation="right"
                      domain={[0, 100]}
                      tickFormatter={(v: number) => `${v}%`}
                      tickLine={false}
                      axisLine={false}
                      width={44}
                      tick={{ fontSize: 12, fill: 'var(--text-secondary)' }}
                    />
                    <Tooltip
                      labelFormatter={(rank) => chartData[Number(rank) - 1]?.name ?? String(rank)}
                      formatter={(v, name) => [name === 'Kumulyativ ulush' ? `${v}%` : formatValue(metric, Number(v)), name]}
                      contentStyle={{ borderRadius: 8, border: '1px solid var(--border)', fontSize: 13 }}
                    />
                    <Bar yAxisId="value" dataKey="value" name={METRIC_LABEL[metric]} fill="var(--brand-500)" radius={[4, 4, 0, 0]} />
                    <Line
                      yAxisId="pct"
                      type="monotone"
                      dataKey="cumulative_pct"
                      name="Kumulyativ ulush"
                      stroke="var(--accent-700)"
                      strokeWidth={2}
                      dot={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card>
              <CardHeader title={`${DIMENSION_LABEL[data.dimension]} bo'yicha jadval`} />
              <div className="table-wrap" style={{ boxShadow: 'none' }}>
                <Table>
                  <thead>
                    <tr>
                      <th>№</th>
                      <th>{DIMENSION_LABEL[data.dimension]}</th>
                      <th className="table__num">{METRIC_LABEL[data.metric]}</th>
                      <th className="table__num">Ulush</th>
                      <th className="table__num">Kumulyativ</th>
                      <th>Sinf</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.key}>
                        <td>{row.rank}</td>
                        <td>{row.name}</td>
                        <td className="table__num"><Num>{formatValue(data.metric, row.value)}</Num></td>
                        <td className="table__num">{formatNumber(row.share_pct, 2)}%</td>
                        <td className="table__num">{formatNumber(row.cumulative_pct, 2)}%</td>
                        <td><Badge className={CLASS_BADGE[row.class]}>{row.class}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </div>
            </Card>
          </div>
        )}
      </div>
    </>
  );
}
