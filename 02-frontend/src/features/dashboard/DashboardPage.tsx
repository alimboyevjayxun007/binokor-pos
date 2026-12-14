import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle, Calendar, Package, Plus, ShoppingCart, Users,
} from 'lucide-react';
import {
  Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import {
  Breadcrumb, Button, Card, CardHeader, ErrorBlock, KpiCard,
  Num, OrderStatusBadge, PageHeader, Progress, Skeleton, Table, Tabs,
} from '@/shared/ui';
import type { TabItem } from '@/shared/ui';
import { getItem } from '@/shared/lib/api';
import { formatDate, formatMoney, formatMoneyShort } from '@/shared/lib/format';
import { qk } from '@/shared/lib/queryKeys';
import { useNow } from '@/shared/hooks';
import type { DashboardReport, SalesChartRange } from '@/shared/types/domain';
import { can, hasRole, isManager, useAuth } from '@/features/auth/auth.store';
import { useSalesChart } from './sales-chart.api';
import { salesChartTick, salesChartTooltipLabel } from './sales-chart.util';

const RANGE_TABS: readonly TabItem<SalesChartRange>[] = [
  { value: 'month', label: 'Oy' },
  { value: 'quarter', label: 'Chorak' },
  { value: 'year', label: 'Yil' },
];

/** Donut diagrammasidagi segment ranglari — brief 8-bo'lim palitrasidan */
const CATEGORY_COLORS = [
  'var(--brand-500)', 'var(--brand-300)', 'var(--accent-500)', 'var(--success-500)', 'var(--neutral-300)',
];

export default function DashboardPage() {
  // SEC-05 — permissions are always read from `useAuth()` at render time.
  const user = useAuth((s) => s.user);
  const canCreateOrder = can(user, 'orders.create');
  const canViewOrders = can(user, 'orders.read');
  // Financial KPIs (turnover, monthly sales, unpaid debt): everything for
  // ADMIN/MENEJER, only sales volume for SOTUVCHI (minimised), nothing for
  // OMBORCHI. Field-level masking: stays role based, like the backend
  // `canSeeFinancialKpi`.
  const canSeeRevenueKpi = hasRole(user, 'ADMIN', 'MENEJER', 'SOTUVCHI');
  const canSeeDebtKpi = isManager(user);

  const [range, setRange] = useState<SalesChartRange>('month');
  const today = useNow();

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: qk.reports.dashboard(),
    queryFn: () => getItem<DashboardReport>('/reports/dashboard'),
  });

  const categoryShare = data?.category_share ?? [];
  const categoryTotal = categoryShare.reduce((sum, c) => sum + c.amount, 0);
  // The turnover charts are omitted by the backend for a role without financial KPIs.
  const showCharts = canSeeRevenueKpi && (!data || data.sales_chart !== undefined);
  const salesChartQuery = useSalesChart(range, showCharts);
  // While another range loads, the previous points stay and are labelled by their own range.
  const salesChart = salesChartQuery.data;
  // `recent_orders` is omitted by the backend without `orders.read`: the card
  // is hidden rather than rendered as an empty table.
  // Money columns of recent orders are omitted for OMBORCHI.
  const showRecentMoney = data?.recent_orders?.some((order) => order.total_amount !== undefined) ?? false;
  const showRecentOrders = canViewOrders && (!data || data.recent_orders !== undefined);

  return (
    <>
      <Breadcrumb items={[{ label: 'Bosh sahifa', to: '/' }, { label: 'Boshqaruv paneli' }]} />

      <PageHeader
        title="Boshqaruv paneli"
        subtitle={`${formatDate(today)} · Markaziy ombor · Bugungi holat`}
        actions={
          <>
            <Button variant="secondary" icon={<Calendar />}>Oxirgi 30 kun</Button>
            {canCreateOrder ? (
              <Link to="/orders/new">
                <Button variant="primary" icon={<Plus />}>Yangi sotuv</Button>
              </Link>
            ) : null}
          </>
        }
      />

      {isError ? (
        <ErrorBlock message="Boshqaruv paneli ma'lumotlarini yuklab bo'lmadi." onRetry={() => refetch()} />
      ) : (
        <div className="flex flex-col gap-5">
          {/*
            KPI qatori — SEC-05: moliyaviy KPI (aylanma/qarz) ADMIN/MENEJER
            uchun to'liq, SOTUVCHI uchun faqat "Oylik sotuv" (minimallashtirilgan,
            🔶 o'z sotuvi ma'nosida), OMBORCHI uchun moliyaviy KPI umuman yo'q.
            "Faol mijozlar"/"Kritik qoldiq" moliyaviy emas — hammaga ko'rinadi.
          */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
            {isLoading || !data ? (
              Array.from({ length: 4 }, (_, i) => <Skeleton key={i} height={128} />)
            ) : (
              <>
                {/*
                  `monthly_sales` — moliyaviy KPI (`canSeeFinancialKpi`,
                  backend OMBORCHI uchun maydonni butunlay olib tashlaydi).
                  `canSeeRevenueKpi` false bo'lganda bu blok render
                  qilinmaydi, lekin TypeScript buni roldan kelib chiqib
                  bilolmaydi — `?? 0` shunchaki tur xavfsizligi uchun,
                  amalda OMBORCHIga hech qachon ko'rsatilmaydi.
                */}
                {canSeeRevenueKpi ? (
                  <KpiCard
                    icon={<ShoppingCart />}
                    tone="brand"
                    label="Oylik sotuv"
                    value={data.monthly_sales ?? 0}
                    kind="money"
                    delta={data.monthly_sales_delta}
                  />
                ) : null}
                {data.active_customers !== undefined ? (
                  <KpiCard
                    icon={<Users />}
                    tone="success"
                    label="Faol mijozlar"
                    value={data.active_customers}
                    kind="number"
                    delta={data.active_customers_delta}
                  />
                ) : null}
                <KpiCard
                  icon={<AlertTriangle />}
                  tone="warning"
                  label="Kritik qoldiq (omborlarda)"
                  value={data.low_stock_count}
                  kind="number"
                  unit="mahsulot"
                  delta={data.low_stock_delta}
                  deltaAsCount
                />
                {canSeeDebtKpi ? (
                  <KpiCard
                    icon={<Package />}
                    tone="danger"
                    label="To'lanmagan"
                    value={data.unpaid_amount ?? 0}
                    kind="money"
                    delta={data.unpaid_delta}
                  />
                ) : null}
              </>
            )}
          </div>

          {/* O'rta qator: Sotuv dinamikasi + Kategoriyalar ulushi */}
          {showCharts ? (
          <div className="grid grid-cols-1 xl:grid-cols-[2fr_1fr] gap-5">
            <Card>
              <CardHeader
                title="Sotuv dinamikasi"
                action={<Tabs items={RANGE_TABS} value={range} onChange={setRange} />}
              />
              {salesChartQuery.isError ? (
                <ErrorBlock message="Sotuv dinamikasini yuklab bo'lmadi." onRetry={() => salesChartQuery.refetch()} />
              ) : !salesChart ? (
                <Skeleton height={280} />
              ) : (
                <div style={{ height: 280, opacity: salesChartQuery.isPlaceholderData ? 0.6 : 1 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={salesChart.points} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                      <defs>
                        <linearGradient id="salesAreaGradient" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="var(--brand-500)" stopOpacity={0.25} />
                          <stop offset="100%" stopColor="var(--brand-500)" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid vertical={false} stroke="var(--neutral-200)" />
                      <XAxis
                        dataKey="period"
                        tickFormatter={(value: string) => salesChartTick(salesChart.range, value)}
                        minTickGap={12}
                        tickLine={false}
                        axisLine={false}
                        tick={{ fontSize: 12, fill: 'var(--text-secondary)' }}
                      />
                      <YAxis
                        tickFormatter={(value: number) => formatMoneyShort(value)}
                        tickLine={false}
                        axisLine={false}
                        width={76}
                        tick={{ fontSize: 12, fill: 'var(--text-secondary)' }}
                      />
                      <Tooltip
                        labelFormatter={(label) => salesChartTooltipLabel(salesChart.range, String(label))}
                        formatter={(value) => [formatMoney(Number(value)), 'Sotuv hajmi']}
                        contentStyle={{
                          borderRadius: 8, border: '1px solid var(--border)', fontSize: 13, boxShadow: 'var(--sh-md)',
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="amount"
                        stroke="var(--brand-500)"
                        strokeWidth={2}
                        fill="url(#salesAreaGradient)"
                        dot={{ r: 3, fill: 'var(--neutral-0)', stroke: 'var(--brand-500)', strokeWidth: 2 }}
                        activeDot={{ r: 4 }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>

            <Card>
              <CardHeader title="Kategoriyalar ulushi" />
              {isLoading || !data ? (
                <Skeleton height={280} />
              ) : (
                <div className="flex flex-col items-center gap-4">
                  <div className="relative" style={{ width: 180, height: 180 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={categoryShare}
                          dataKey="amount"
                          nameKey="name"
                          innerRadius={62}
                          outerRadius={88}
                          paddingAngle={2}
                          stroke="none"
                        >
                          {categoryShare.map((entry, index) => (
                            <Cell key={entry.name} fill={CATEGORY_COLORS[index % CATEGORY_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(value) => [formatMoney(Number(value)), 'Summa']}
                          contentStyle={{ borderRadius: 8, border: '1px solid var(--border)', fontSize: 13 }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                      <span className="t-caption muted">Jami</span>
                      <span className="t-h3" style={{ fontWeight: 700 }}>{formatMoneyShort(categoryTotal)}</span>
                    </div>
                  </div>
                  <ul className="flex w-full flex-col gap-2">
                    {categoryShare.map((item, index) => (
                      <li key={item.name} className="flex items-center gap-2 t-small">
                        <span
                          className="inline-block flex-shrink-0 rounded-full"
                          style={{ width: 8, height: 8, background: CATEGORY_COLORS[index % CATEGORY_COLORS.length] }}
                          aria-hidden
                        />
                        <span className="flex-1 truncate">{item.name}</span>
                        <span className="muted" style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                          {item.percent}%
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Card>
          </div>
          ) : null}

          {/* Pastki qator: Oxirgi sotuvlar + Kritik qoldiqlar */}
          <div className={`grid grid-cols-1 gap-5${showRecentOrders ? ' xl:grid-cols-[2fr_1fr]' : ''}`}>
            {showRecentOrders ? (
              <Card>
                <CardHeader
                  title="Oxirgi sotuvlar"
                  action={canViewOrders ? (
                    <Link to="/orders"><Button variant="ghost" size="sm">Hammasini ko'rish</Button></Link>
                  ) : undefined}
                />
                {isLoading || !data ? (
                  <Skeleton height={240} />
                ) : (
                  <div className="table-wrap" style={{ boxShadow: 'none' }}>
                    <Table className="dash-table">
                      <thead>
                        <tr>
                          <th>Raqam</th>
                          <th>Mijoz</th>
                          {showRecentMoney ? <th className="table__num">Summa</th> : null}
                          <th>Holat</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(data.recent_orders ?? []).slice(0, 5).map((order) => (
                          <tr key={order.id}>
                            <td><Link to={`/orders/${order.id}`}>{order.order_number}</Link></td>
                            <td>{order.customer?.full_name ?? '—'}</td>
                            {showRecentMoney ? (
                              <td className="table__num"><Num>{formatMoney(order.total_amount ?? 0)}</Num></td>
                            ) : null}
                            <td><OrderStatusBadge value={order.status} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                  </div>
                )}
              </Card>
            ) : null}

            <Card>
              <CardHeader title="Kritik qoldiqlar" />
              {isLoading || !data ? (
                <Skeleton height={240} />
              ) : (
                <div className="flex flex-col gap-3">
                  {data.low_stock_items.slice(0, 5).map((item) => {
                    const ratio = item.min_stock > 0 ? item.quantity / item.min_stock : 0;
                    const tone = ratio < 0.2 ? 'danger' : 'warning';
                    return (
                      <div key={`${item.product_id}-${item.warehouse_name}`} className="flex flex-col gap-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="truncate" style={{ fontSize: 13, fontWeight: 600 }}>{item.product_name}</span>
                          <span
                            className="flex-shrink-0 whitespace-nowrap"
                            style={{
                              fontSize: 'var(--fs-small)', fontWeight: 600, fontVariantNumeric: 'tabular-nums',
                              color: tone === 'danger' ? 'var(--danger-500)' : 'var(--accent-700)',
                            }}
                          >
                            {`${item.quantity} / ${item.min_stock} ${item.unit}`}
                          </span>
                        </div>
                        <span className="t-caption truncate" style={{ color: 'var(--text-secondary)' }}>
                          {item.warehouse_name}
                        </span>
                        <Progress value={item.quantity} max={item.min_stock} tone={tone} />
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
