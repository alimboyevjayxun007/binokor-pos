import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Download, FileText } from 'lucide-react';
import {
  Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import {
  Avatar, Breadcrumb, Button, Card, CardHeader, EmptyState, ErrorBlock, Input,
  LoadingBlock, Num, PageHeader, Select, StatBox, Table, toast,
} from '@/shared/ui';
import { getItem, getList } from '@/shared/lib/api';
import { csvFileName, downloadCsv, type CsvColumn } from '@/shared/lib/csv';
import {
  formatDate, formatMonth, formatMoney, formatMoneyShort, formatQuantity, toInputDate,
} from '@/shared/lib/format';
import { qk } from '@/shared/lib/queryKeys';
import type { Category, SalesReport, Warehouse } from '@/shared/types/domain';
import { can, useAuth } from '@/features/auth/auth.store';

interface SalesFilters {
  from: string;
  to: string;
  warehouseId: string;
  categoryId: string;
}

function createDefaultFilters(): SalesFilters {
  const to = new Date();
  const from = new Date(to);
  from.setDate(from.getDate() - 180);
  return { from: toInputDate(from), to: toInputDate(to), warehouseId: '', categoryId: '' };
}

function buildParams(filters: SalesFilters): Record<string, unknown> {
  const params: Record<string, unknown> = { from: filters.from, to: filters.to };
  if (filters.warehouseId) params.warehouseId = filters.warehouseId;
  if (filters.categoryId) params.categoryId = filters.categoryId;
  return params;
}

type TopProductItem = SalesReport['top_products'][number];
type TopCustomerItem = NonNullable<SalesReport['top_customers']>[number];

/**
 * "Oylar kesimida tushum va foyda" grafigining legendasi — maketga
 * (11-hisobotlar.html:223-225) mos "Tushum → Foyda" tartibida statik
 * ko'rsatiladi. Recharts'ning o'z `<Legend>` kontekst-payload'i bu tartibni
 * kafolatlamaydi (ko'ra: FIGMA-FIX 7.1 izohi pastda), shuning uchun
 * `Legend`ga `content` sifatida beriladi — kiruvchi propslar ataylab
 * e'tiborga olinmaydi.
 */
function RevenueProfitLegend() {
  return (
    <ul className="flex items-center gap-5 t-small muted" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      <li className="flex items-center gap-1.5">
        <span className="inline-block" style={{ width: 10, height: 10, borderRadius: 2, background: 'var(--brand-500)' }} aria-hidden />
        Tushum
      </li>
      <li className="flex items-center gap-1.5">
        <span className="inline-block" style={{ width: 10, height: 10, borderRadius: 2, background: 'var(--success-500)' }} aria-hidden />
        Foyda
      </li>
    </ul>
  );
}

/**
 * Pul qiymatlari CSV ga BUTUN son sifatida yoziladi. So'mda tiyin yo'q, va
 * hisobotdagi tushum chegirmaga mutanosib taqsimlanganda kasrli chiqadi
 * (masalan 400277867.963743) — Excel da bu xunuk ko'rinadi.
 */
const pul = (value: number) => Math.round(value);

const TOP_PRODUCTS_CSV: CsvColumn<TopProductItem>[] = [
  { header: 'ID', value: (p) => p.product_id },
  { header: 'Mahsulot', value: (p) => p.name },
  { header: 'Miqdor', value: (p) => p.quantity },
  { header: "O'lchov birligi", value: (p) => p.unit },
  { header: 'Tushum', value: (p) => pul(p.revenue) },
];

const TOP_CUSTOMERS_CSV: CsvColumn<TopCustomerItem>[] = [
  { header: 'ID', value: (p) => p.customer_id },
  { header: 'Mijoz', value: (p) => p.full_name },
  { header: 'Sotuvlar soni', value: (p) => p.order_count },
  { header: 'Jami summa', value: (p) => pul(p.total) },
];

export default function ReportsPage() {
  const user = useAuth((s) => s.user);
  const [draft, setDraft] = useState<SalesFilters>(createDefaultFilters);
  const [applied, setApplied] = useState<SalesFilters>(createDefaultFilters);

  const appliedParams = buildParams(applied);
  // `top_customers` needs `customers.read`; the backend omits the field otherwise.
  const canSeeCustomers = can(user, 'customers.read');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: qk.reports.sales(appliedParams),
    queryFn: () => getItem<SalesReport>('/reports/sales', appliedParams),
  });

  const { data: warehousesData } = useQuery({
    queryKey: qk.warehouses.list({ limit: 100 }),
    queryFn: () => getList<Warehouse>('/warehouses', { limit: 100 }),
    enabled: can(user, 'warehouses.read'),
  });

  const { data: categoriesData } = useQuery({
    queryKey: qk.categories.list({ onlyRoot: true, limit: 100 }),
    queryFn: () => getList<Category>('/categories', { onlyRoot: true, limit: 100 }),
    enabled: can(user, 'categories.read'),
  });

  const handleApply = () => setApplied(draft);

  const handleReset = () => {
    const fresh = createDefaultFilters();
    setDraft(fresh);
    setApplied(fresh);
  };

  const handleExportProducts = () => {
    if (!data?.top_products?.length) {
      toast.info("Eksport qilish uchun mahsulotlar ma'lumoti yo'q");
      return;
    }
    downloadCsv(csvFileName('eng-kop-sotilgan-mahsulotlar'), data.top_products, TOP_PRODUCTS_CSV);
  };

  const topCustomers = canSeeCustomers ? data?.top_customers : undefined;
  // While loading the export button stays (disabled), as for the products export.
  const showCustomersExport = canSeeCustomers && (!data || topCustomers !== undefined);

  const handleExportCustomers = () => {
    if (!topCustomers?.length) {
      toast.info("Eksport qilish uchun mijozlar ma'lumoti yo'q");
      return;
    }
    downloadCsv(csvFileName('eng-faol-mijozlar'), topCustomers, TOP_CUSTOMERS_CSV);
  };

  const handleGenerateReport = () => {
    setApplied(draft);
    refetch();
  };

  return (
    <>
      <Breadcrumb items={[{ label: 'Bosh sahifa', to: '/' }, { label: 'Hisobotlar' }]} />

      <PageHeader
        title="Hisobotlar"
        subtitle={`${formatDate(applied.from)} — ${formatDate(applied.to)} oralig'idagi tahliliy ko'rsatkichlar`}
        actions={
          <>
            <Button
              variant="secondary"
              icon={<Download size={16} />}
              onClick={handleExportProducts}
              disabled={!data || data.top_products.length === 0}
            >
              Mahsulotlar CSV
            </Button>
            {showCustomersExport ? (
              <Button
                variant="secondary"
                icon={<Download size={16} />}
                onClick={handleExportCustomers}
                disabled={!topCustomers || topCustomers.length === 0}
              >
                Mijozlar CSV
              </Button>
            ) : null}
            {/* FIGMA-FIX 4: mavjud bo'lmagan PDF eksportni UI da reklama
                qilmaslik uchun tugma olib tashlandi (backlog:
                docs/KELGUSI-BOSQICH.md). CSV eksportlari o'z joyida qoladi. */}
            <Button variant="primary" icon={<FileText size={16} />} onClick={handleGenerateReport}>
              Hisobot yaratish
            </Button>
          </>
        }
      />

      <div className="flex flex-col gap-5">
        {/* FILTR PANELI */}
        <Card>
          <div className="flex flex-wrap items-end gap-3">
            <Input
              type="date"
              aria-label="Sanadan"
              value={draft.from}
              onChange={(e) => setDraft((prev) => ({ ...prev, from: e.target.value }))}
            />
            <span className="t-small muted">—</span>
            <Input
              type="date"
              aria-label="Sanagacha"
              value={draft.to}
              onChange={(e) => setDraft((prev) => ({ ...prev, to: e.target.value }))}
            />
            <Select
              aria-label="Ombor"
              value={draft.warehouseId}
              onChange={(e) => setDraft((prev) => ({ ...prev, warehouseId: e.target.value }))}
            >
              <option value="">Barcha omborlar</option>
              {warehousesData?.data.map((w) => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </Select>
            <Select
              aria-label="Kategoriya"
              value={draft.categoryId}
              onChange={(e) => setDraft((prev) => ({ ...prev, categoryId: e.target.value }))}
            >
              <option value="">Barcha kategoriyalar</option>
              {categoriesData?.data.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
            <div className="flex-1" />
            <Button variant="primary" onClick={handleApply}>Qo'llash</Button>
            <Button variant="ghost" onClick={handleReset}>Tozalash</Button>
          </div>
        </Card>

        {isLoading ? (
          <LoadingBlock />
        ) : isError || !data ? (
          <ErrorBlock message="Hisobot ma'lumotlarini yuklab bo'lmadi." onRetry={() => refetch()} />
        ) : data.monthly.length === 0 ? (
          <EmptyState title="Tanlangan davrda sotuv topilmadi" />
        ) : (
          <>
            {/* XULOSA QATORI — FIGMA-FIX 7.2: qat'iy `lg:grid-cols-6` 4-6
                shartli StatBox (pul qiymatlari uzun, masalan
                "2 721 160 400 so'm") bilan 1440px va 1280px'da ham siqilib,
                matn karta chetidan chiqib ketardi (o'lchandi: 35px tashqariga
                toshib chiqish). `auto-fit`/`minmax` har bir kartaga eng kamida
                190px kafolatlaydi — yetmasa qator avtomatik ko'payadi
                (kolonka soni emas, qatorlar soni o'zgaradi). */}
            <div className="grid gap-5" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))' }}>
              <StatBox label="Jami tushum" value={data.total_revenue} kind="money" />
              <StatBox label="Sotuvlar soni" value={data.order_count} kind="number" unit="ta" />
              <StatBox label="O'rtacha chek" value={data.average_check} kind="money" />
              <StatBox
                label="Sof foyda"
                value={data.net_profit}
                kind="money"
                tone="success"
                hint={`+${data.net_profit_delta}%`}
              />
              {/* RET-08 — naqd oqimi (payments TOLOV/QAYTARISH), hisob-faktura tushumidan farqli. */}
              {data.net_cash_flow !== undefined ? (
                <StatBox
                  label="Naqd oqimi"
                  value={data.net_cash_flow}
                  kind="money"
                  tone={data.net_cash_flow < 0 ? 'danger' : undefined}
                />
              ) : null}
              {/* POS-04 (ACCEPTANCE.md, E-bo'lim) — soliq hisoboti uchun QQS yig'indisi. */}
              {data.vat_total !== undefined ? (
                <StatBox label="QQS yig'indisi" value={data.vat_total} kind="money" />
              ) : null}
            </div>

            {/* ASOSIY GRAFIK */}
            <Card>
              <CardHeader title="Oylar kesimida tushum va foyda" />
              <div style={{ height: 280 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.monthly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke="var(--neutral-200)" />
                    <XAxis
                      dataKey="month"
                      tickFormatter={(value: string) => formatMonth(value)}
                      tickLine={false}
                      axisLine={false}
                      tick={{ fontSize: 12, fill: 'var(--text-secondary)' }}
                    />
                    <YAxis
                      tickFormatter={(value: number) => formatMoneyShort(value)}
                      tickLine={false}
                      axisLine={false}
                      width={56}
                      tick={{ fontSize: 12, fill: 'var(--text-secondary)' }}
                    />
                    <Tooltip
                      labelFormatter={(label) => formatMonth(String(label))}
                      formatter={(value, name) => [formatMoney(Number(value)), name]}
                      contentStyle={{ borderRadius: 8, border: '1px solid var(--border)', fontSize: 13 }}
                    />
                    {/* FIGMA-FIX 7.1: Recharts v3 Legend payloadni kontekstdan
                        (`useLegendPayload`) oladi — `payload` prop'i butunlay
                        e'tiborga olinmaydi (`component/Legend.js` da
                        `contextPayload` har doim ishlatiladi), shuning uchun
                        u amalda `<Bar>` e'lon tartibiga teskari (Foyda,
                        Tushum) chiqadi — jonli sahifada tasdiqlangan. Maketda
                        "Tushum → Foyda" (11-hisobotlar.html:223-225) bo'lgani
                        uchun `content` orqali statik legenda beriladi — u
                        kontekst payload'ini butunlay e'tiborsiz qoldiradi. */}
                    <Legend verticalAlign="top" align="left" height={32} content={<RevenueProfitLegend />} />
                    <Bar dataKey="revenue" name="Tushum" fill="var(--brand-500)" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="profit" name="Foyda" fill="var(--success-500)" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            {/* PASTKI QATOR */}
            <div className={`grid grid-cols-1 gap-5${topCustomers ? ' lg:grid-cols-2' : ''}`}>
              <Card>
                <CardHeader title="Eng ko'p sotilgan mahsulotlar" />
                <div className="table-wrap" style={{ boxShadow: 'none' }}>
                  <Table>
                    <thead>
                      <tr>
                        <th>№</th>
                        <th>Mahsulot</th>
                        <th className="table__num">Sotildi</th>
                        <th className="table__num">Tushum</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.top_products.slice(0, 6).map((product, index) => (
                        <tr key={product.product_id}>
                          <td>{index + 1}</td>
                          <td><Link to={`/products/${product.product_id}`}>{product.name}</Link></td>
                          <td className="table__num">{formatQuantity(product.quantity, product.unit)}</td>
                          <td className="table__num"><Num>{formatMoney(product.revenue)}</Num></td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                </div>
              </Card>

              {topCustomers ? (
                <Card>
                  <CardHeader title="Eng faol mijozlar" />
                  <div className="flex flex-col gap-3">
                    {topCustomers.slice(0, 6).map((customer) => (
                      <div key={customer.customer_id} className="flex items-center gap-3">
                        <Avatar name={customer.full_name} tone={customer.full_name.startsWith('"') ? 'brand' : 'accent'} />
                        <div className="min-w-0 flex-1">
                          <div className="truncate t-body-strong">{customer.full_name}</div>
                          <div className="t-caption muted">{customer.order_count} ta sotuv</div>
                        </div>
                        <div
                          className="flex-shrink-0 whitespace-nowrap t-body-strong"
                          style={{ fontVariantNumeric: 'tabular-nums' }}
                        >
                          {formatMoney(customer.total)}
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              ) : null}
            </div>
          </>
        )}
      </div>
    </>
  );
}
