import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  canSeeCustomerContact, canSeeFinancialKpi, canSeeMoney, CRITICAL_STOCK_SQL, holdsCustomersRead,
  resolveOwnWarehouseIds, warehouseScopeSql,
} from '../../common/index.js';
import { In, Not, Repository } from 'typeorm';
import {
  Category, Order, OrderItem, OrderStatus, Payment, Stock, UserRole,
} from '../../database/entities/index.js';
import { averageCheck, netProfit, percentDelta, sharePercent } from './report-math.util.js';
import type { SalesQueryDto } from './dto/sales-query.dto.js';
import type { TopProductsQueryDto } from './dto/top-products-query.dto.js';
import type { AbcQueryDto } from './dto/abc-query.dto.js';
import { ABC_DEFAULT_A_SHARE, ABC_DEFAULT_B_SHARE, classifyAbc, isValidAbcThresholds } from './abc-math.util.js';
import type {
  AbcReport, DashboardRecentOrder, DashboardReport, SalesChartReport, SalesReport, StockReport, TopProductRow,
} from './report.types.js';
import { CHART_BUCKET_SQL, chartBuckets, fillChartPoints, type SalesChartRange } from './sales-chart.util.js';

/** `SUM`/`COUNT` kabi agregatsiyalar `pg` drayveridan satr sifatida keladi. */
function num(value: string | number | null | undefined): number {
  return value === null || value === undefined ? 0 : Number(value);
}

function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1, 0, 0, 0, 0);
}

function addMonths(d: Date, delta: number): Date {
  return new Date(d.getFullYear(), d.getMonth() + delta, 1);
}

function monthKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Har bir `order_item`ning chegirma hisobga olingan ("prorated") tushumi.
 *
 * `order_items.total_price` yig'indisi — chegirmagacha bo'lgan `subtotal`.
 * Agar `top_products`/`top_customers` xom `total_price` bo'yicha hisoblansa,
 * ularning yig'indisi chegirma bo'lgan sotuvlarda `total_revenue`
 * (chegirmadan keyingi haqiqiy tushum) dan OSHIB ketishi mumkin — 1-bosqichda
 * aynan shu nomuvofiqlik xato sifatida topilgan edi.
 *
 * Yechim: har bir qatorning ulushini buyurtma darajasidagi chegirma
 * nisbatiga ("total_amount / subtotal") qarab mutanosib kamaytiramiz.
 * Natijada BARCHA qatorlar yig'indisi aynan `total_amount`ga teng bo'ladi —
 * demak har qanday QISM YIG'INDI (top 6 ham) `total_revenue`dan oshmaydi.
 */
const PRORATED_REVENUE_SQL = 'COALESCE(oi.total_price * o.total_amount / NULLIF(o.subtotal, 0), oi.total_price)';

@Injectable()
export class ReportsService {
  constructor(
    @InjectRepository(Order) private readonly orders: Repository<Order>,
    @InjectRepository(OrderItem) private readonly orderItems: Repository<OrderItem>,
    @InjectRepository(Stock) private readonly stockRepo: Repository<Stock>,
    @InjectRepository(Category) private readonly categories: Repository<Category>,
    @InjectRepository(Payment) private readonly paymentsRepo: Repository<Payment>,
  ) {}

  /* ======================== GET /reports/dashboard ======================== */

  /**
   * Soha mutaxassisi auditi (2026-11-11): `monthly_sales` ilgari HECH QANDAY
   * foydalanuvchi filtrisiz hisoblanardi — SOTUVCHI ADMIN bilan BIR XIL
   * raqamni (butun do'kon aylanmasini) ko'rardi, garchi `DashboardPage.tsx`
   * va ACCEPTANCE.md ruxsat matritsasi SOTUVCHI uchun "🔶 o'z sotuvi
   * (minimallashtirilgan)" deb talab qilsa ham. Endi SOTUVCHI uchun bu KPI
   * FAQAT shu xodim yaratgan sotuvlar (`o.user_id = userId`) bo'yicha SQL
   * darajasida hisoblanadi; ADMIN/MENEJER/OMBORCHI uchun o'zgarishsiz
   * (butun do'kon ko'rsatkichi).
   *
   * UX-FIX (2026-11-14): `unpaid_amount` xuddi shu `salesOwnerId` bilan
   * SOTUVCHI uchun chegaralanadi (`sumUnpaid`) — ilgari faqat
   * `monthly_sales` chegaralangan, `unpaid_amount` esa filtrsiz butun
   * do'kon qarzini qaytarardi (bir funksiya ichida himoya darajasi
   * nomuvofiq edi).
   */
  async dashboard(
    role: UserRole, userId: number, storeId: number | null, permissions: readonly string[],
  ): Promise<DashboardReport> {
    // `recent_orders` is order data and carries customer contact: it follows
    // `orders.read` and `customers.read`, so a revoke does not leave it open here.
    const canReadOrders = permissions.includes('orders.read');
    const canSeeContact = holdsCustomersRead(permissions) && canSeeCustomerContact(role);
    const now = new Date();
    const monthStart = startOfMonth(now);
    const nextMonthStart = addMonths(now, 1);
    const prevMonthStart = addMonths(now, -1);
    const salesOwnerId = role === UserRole.SOTUVCHI ? userId : undefined;
    // ADR-12 — OMBORCHI: stock figures and recent orders cover his own warehouses only.
    const scope = await resolveOwnWarehouseIds(this.stockRepo.manager, { id: userId, role, storeId });

    const [
      currentSales, previousSales,
      activeCustomers, activeThisMonth, activeLastMonth,
      lowStockCount, lowStockItems,
      unpaidAmount,
      salesChart, categoryShare,
      recentOrders,
    ] = await Promise.all([
      this.sumOrderTotals(monthStart, nextMonthStart, storeId, salesOwnerId),
      this.sumOrderTotals(prevMonthStart, monthStart, storeId, salesOwnerId),
      this.countDistinctCustomers(storeId),
      this.countDistinctCustomers(storeId, monthStart, nextMonthStart),
      this.countDistinctCustomers(storeId, prevMonthStart, monthStart),
      this.countCriticalProducts(storeId, scope),
      this.listLowStockItems(5, storeId, scope),
      // UX-FIX (2026-11-14) — `unpaid_amount` ilgari `salesOwnerId`siz
      // chaqirilardi: `monthly_sales` SOTUVCHI uchun to'g'ri `o.user_id`
      // bo'yicha chegaralangan bo'lsa-da, `unpaid_amount` BUTUN do'konning
      // umumiy qarzini qaytarardi (himoya darajasi bir xil funksiya ichida
      // nomuvofiq edi — `canSeeFinancialKpi` OMBORCHIdan olib tashlaydi,
      // lekin SOTUVCHI qolgan maydon orqali boshqalarning qarzini ko'rardi).
      // Endi SOTUVCHI uchun ham FAQAT shu xodim yaratgan sotuvlar bo'yicha
      // (`monthly_sales` bilan bir xil `ownerId` naqshi) hisoblanadi.
      this.sumUnpaid(storeId, salesOwnerId),
      this.buildSalesChart(now, storeId, salesOwnerId),
      this.buildCategoryShare(storeId, salesOwnerId),
      canReadOrders && (scope === null || scope.length > 0)
        ? this.orders.find({
            where: {
              status: Not(OrderStatus.BEKOR_QILINGAN),
              store_id: storeId ?? -1,
              ...(scope !== null ? { warehouse_id: In(scope) } : {}),
            },
            relations: { customer: true, warehouse: true, user: true },
            order: { created_at: 'DESC' },
            take: 5,
          })
        : Promise.resolve([]),
    ]);

    const report: DashboardReport = {
      monthly_sales: currentSales,
      monthly_sales_delta: percentDelta(previousSales, currentSales),
      active_customers: activeCustomers,
      active_customers_delta: percentDelta(activeLastMonth, activeThisMonth),
      low_stock_count: lowStockCount,
      // Tarixiy qoldiq hisobotlari saqlanmaydi (faqat joriy `stock.quantity`
      // bor) — ishonchli o'tgan oy bilan solishtirish uchun ma'lumot yetarli
      // emas, shuning uchun soxta raqam qo'ymasdan 0 qaytaramiz.
      low_stock_delta: 0,
      unpaid_amount: unpaidAmount,
      // Xuddi shunday: `paid_amount` vaqt bo'yicha o'zgarib boradi va uning
      // o'tgan oy oxiridagi holatini ishonchli tiklash uchun maxsus tarix
      // jadvali kerak — yo'q, shuning uchun 0.
      unpaid_delta: 0,
      sales_chart: salesChart,
      category_share: categoryShare,
      recent_orders: recentOrders.map((order) => this.toRecentOrder(order, canSeeContact, canSeeMoney(role))),
      low_stock_items: lowStockItems,
    };

    // B2/B3 nachalnigi auditi (2026-11-13) — moliyaviy KPI (oylik aylanma,
    // umumiy to'lanmagan qarz) ilgari BARCHA rolga (shu jumladan OMBORCHI)
    // qaytardi; `DashboardPage.tsx` ularni faqat UI darajasida (`canSeeRevenueKpi`/
    // `canSeeDebtKpi`) yashirardi — Network panelini ochgan OMBORCHI bu
    // raqamlarni bemalol o'qiy olardi. UI'da yashirish himoya emas (SEC-02/
    // SEC-05 bilan bir xil tur xato), shuning uchun endi maydonlarning O'ZI
    // javobdan olib tashlanadi (`delete`, `0`/`null` emas).
    if (!canReadOrders) delete report.recent_orders;

    if (!canSeeFinancialKpi(role)) {
      delete report.monthly_sales;
      delete report.monthly_sales_delta;
      delete report.unpaid_amount;
      delete report.unpaid_delta;
      // The charts are turnover figures too: the same rule as the KPI cards above.
      delete report.sales_chart;
      delete report.category_share;
    }

    // ADR-12 — customers are not the warehouse keeper's business: no customer KPIs.
    if (!canSeeMoney(role)) {
      delete report.active_customers;
      delete report.active_customers_delta;
    }

    return report;
  }

  /**
   * SEC-02/PII (ACCEPTANCE.md, B-bo'lim) — `recent_orders` ichidagi
   * `customer` xom entity sifatida qaytarilsa, `phone`/`email`/`address`/
   * `inn` BARCHA rolga (dashboard — ADMIN/MENEJER/OMBORCHI/SOTUVCHI uchun
   * ham ochiq) sizib chiqardi. `OrdersService.pickCustomer` bilan BIR XIL
   * qoida — `canSeeCustomerContact` — qo'llanadi, qolgan bog'lanishlar esa
   * `orders.service.ts` dagi kabi qisqartiriladi.
   */
  private toRecentOrder(order: Order, canSeeContact: boolean, withMoney: boolean): DashboardRecentOrder {
    const item: DashboardRecentOrder = {
      id: order.id,
      order_number: order.order_number,
      customer_id: order.customer_id,
      warehouse_id: order.warehouse_id,
      user_id: order.user_id,
      status: order.status,
      payment_status: order.payment_status,
      subtotal: order.subtotal,
      discount: order.discount,
      total_amount: order.total_amount,
      paid_amount: order.paid_amount,
      note: order.note,
      created_at: order.created_at,
      updated_at: order.updated_at,
      customer: order.customer ? this.pickRecentCustomer(order.customer, canSeeContact) : undefined,
      warehouse: order.warehouse ? { id: order.warehouse.id, name: order.warehouse.name } : undefined,
      user: order.user ? { id: order.user.id, full_name: order.user.full_name } : undefined,
    };
    // ADR-12 — OMBORCHI sees no money: the amounts and the payment status are omitted.
    if (!withMoney) {
      delete item.payment_status;
      delete item.subtotal;
      delete item.discount;
      delete item.total_amount;
      delete item.paid_amount;
    }
    return item;
  }

  /**
   * Same rule as `OrdersService.pickCustomer`: `phone` is removed entirely for
   * OMBORCHI and for a caller without `customers.read`.
   */
  private pickRecentCustomer(
    customer: Order['customer'],
    canSeeContact: boolean,
  ): NonNullable<DashboardRecentOrder['customer']> {
    const brief: NonNullable<DashboardRecentOrder['customer']> = {
      id: customer.id, full_name: customer.full_name, type: customer.type, phone: customer.phone,
    };
    if (!canSeeContact) delete brief.phone;
    return brief;
  }

  /** `ownerId` berilsa — faqat shu foydalanuvchi yaratgan sotuvlar (SOTUVCHI dashboard scoping). */
  private async sumOrderTotals(start: Date, end: Date, storeId: number | null, ownerId?: number): Promise<number> {
    const qb = this.orders
      .createQueryBuilder('o')
      .select('COALESCE(SUM(o.total_amount), 0)', 'sum')
      .where('o.store_id = :storeId', { storeId })
      .andWhere('o.status != :cancelled', { cancelled: OrderStatus.BEKOR_QILINGAN })
      .andWhere('o.created_at >= :start', { start })
      .andWhere('o.created_at < :end', { end });
    if (ownerId !== undefined) qb.andWhere('o.user_id = :ownerId', { ownerId });
    const row = await qb.getRawOne<{ sum: string }>();
    return num(row?.sum);
  }

  private async countDistinctCustomers(storeId: number | null, start?: Date, end?: Date): Promise<number> {
    const qb = this.orders
      .createQueryBuilder('o')
      .select('COUNT(DISTINCT o.customer_id)', 'count')
      .where('o.store_id = :storeId', { storeId })
      .andWhere('o.status != :cancelled', { cancelled: OrderStatus.BEKOR_QILINGAN });
    if (start) qb.andWhere('o.created_at >= :start', { start });
    if (end) qb.andWhere('o.created_at < :end', { end });
    const row = await qb.getRawOne<{ count: string }>();
    return num(row?.count);
  }

  /**
   * `low_stock_count` — Dashboard "Kritik qoldiq" KPI card.
   *
   * ADR-12: the card counts DISTINCT active products that have at least one
   * stock row (in scope) satisfying `CRITICAL_STOCK_SQL` — the brief's rule 7,
   * `stock.quantity <= products.min_stock` per warehouse row, with
   * `min_stock > 0`. This is the same predicate (and the same `is_active`
   * filter) as the "Kritik qoldiqlar" list below, so the card and the list
   * cannot disagree (the card used to compare the TOTAL stock and said 0 while
   * the list showed rows).
   *
   * Deliberately NOT the basis of the products page: `ProductsService.findLowStock`
   * and `levelSqlFor` keep judging a product by its total stock.
   * `scope` limits the rows to the warehouses of an OMBORCHI (`null` = all).
   */
  private async countCriticalProducts(storeId: number | null, scope: readonly number[] | null): Promise<number> {
    const row = await this.stockRepo
      .createQueryBuilder('s')
      .innerJoin('s.product', 'p')
      .select('COUNT(DISTINCT s.product_id)', 'count')
      .where('s.store_id = :storeId', { storeId })
      .andWhere('p.is_active = true')
      .andWhere(CRITICAL_STOCK_SQL)
      .andWhere(warehouseScopeSql('s.warehouse_id', scope))
      .getRawOne<{ count: string }>();
    return num(row?.count);
  }

  /**
   * Dashboard "Kritik qoldiqlar" LIST (examples) — one row per warehouse
   * (`warehouse_name` shows where it ran out). It uses the same predicate as
   * `countCriticalProducts()` (`CRITICAL_STOCK_SQL`, active products), so the
   * KPI number is the count of distinct products behind these rows.
   */
  private async listLowStockItems(
    limit: number, storeId: number | null, scope: readonly number[] | null,
  ): Promise<DashboardReport['low_stock_items']> {
    const rows = await this.stockRepo
      .createQueryBuilder('s')
      .innerJoin('s.product', 'p')
      .innerJoin('s.warehouse', 'w')
      .innerJoin('p.unit', 'unit')
      .where('s.store_id = :storeId', { storeId })
      .andWhere('p.is_active = true')
      .andWhere(CRITICAL_STOCK_SQL)
      .andWhere(warehouseScopeSql('s.warehouse_id', scope))
      .select('s.product_id', 'product_id')
      .addSelect('p.name', 'product_name')
      .addSelect('w.name', 'warehouse_name')
      .addSelect('s.quantity', 'quantity')
      .addSelect('p.min_stock', 'min_stock')
      .addSelect('unit.short_name', 'unit')
      // Eng kritiklari (qoldiq/chegara nisbati eng kichik) birinchi.
      .orderBy('s.quantity / p.min_stock', 'ASC')
      .addOrderBy('s.id', 'ASC')
      .limit(limit)
      .getRawMany<{
        product_id: number; product_name: string; warehouse_name: string;
        quantity: string; min_stock: string; unit: string;
      }>();

    return rows.map((r) => ({
      product_id: Number(r.product_id),
      product_name: r.product_name,
      warehouse_name: r.warehouse_name,
      quantity: num(r.quantity),
      min_stock: num(r.min_stock),
      unit: r.unit,
    }));
  }

  /**
   * RET-08 — naqd oqimi: `SUM(CASE type='TOLOV' THEN amount ELSE -amount
   * END)`. `TOLOV` (odatiy to'lov) qo'shadi, `QAYTARISH` (bekor qilingan
   * sotuvdan kassadan qaytarilgan pul) ayiradi — ikkisida ham `amount`
   * bazada MUSBAT saqlanadi (`payments.CHECK(amount>0)`), ishora shu
   * `CASE`da hal qilinadi.
   */
  private async sumCashFlow(dto: SalesQueryDto, storeId: number | null): Promise<number> {
    const qb = this.paymentsRepo
      .createQueryBuilder('pm')
      .innerJoin('pm.order', 'o')
      .select("COALESCE(SUM(CASE WHEN pm.type = 'TOLOV' THEN pm.amount ELSE -pm.amount END), 0)", 'flow')
      .where('o.store_id = :storeId', { storeId });

    if (dto.from) qb.andWhere('pm.paid_at >= :from', { from: `${dto.from}T00:00:00.000Z` });
    if (dto.to) qb.andWhere('pm.paid_at <= :to', { to: `${dto.to}T23:59:59.999Z` });
    if (dto.warehouseId) qb.andWhere('o.warehouse_id = :warehouseId', { warehouseId: dto.warehouseId });

    const row = await qb.getRawOne<{ flow: string }>();
    return num(row?.flow);
  }

  /** `ownerId` berilsa — faqat shu foydalanuvchi yaratgan sotuvlar (SOTUVCHI dashboard scoping, `sumOrderTotals` bilan bir xil naqsh). */
  private async sumUnpaid(storeId: number | null, ownerId?: number): Promise<number> {
    const qb = this.orders
      .createQueryBuilder('o')
      .select('COALESCE(SUM(o.total_amount - o.paid_amount), 0)', 'sum')
      .where('o.store_id = :storeId', { storeId })
      .andWhere('o.status != :cancelled', { cancelled: OrderStatus.BEKOR_QILINGAN });
    if (ownerId !== undefined) qb.andWhere('o.user_id = :ownerId', { ownerId });
    const row = await qb.getRawOne<{ sum: string }>();
    return num(row?.sum);
  }

  /** Oxirgi 6 oy (joriy oy bilan birga), bekor qilinganlarsiz. */
  private async buildSalesChart(
    now: Date,
    storeId: number | null,
    ownerId?: number,
  ): Promise<NonNullable<DashboardReport['sales_chart']>> {
    const chartStart = startOfMonth(addMonths(now, -5));
    const qb = this.orders
      .createQueryBuilder('o')
      .select("to_char(o.created_at, 'YYYY-MM')", 'month')
      .addSelect('COALESCE(SUM(o.total_amount), 0)', 'amount')
      .where('o.store_id = :storeId', { storeId })
      .andWhere('o.status != :cancelled', { cancelled: OrderStatus.BEKOR_QILINGAN })
      .andWhere('o.created_at >= :chartStart', { chartStart })
      .groupBy("to_char(o.created_at, 'YYYY-MM')");
    // SOTUVCHI sees only their own sales, like the KPI cards.
    if (ownerId !== undefined) qb.andWhere('o.user_id = :ownerId', { ownerId });
    const rows = await qb.getRawMany<{ month: string; amount: string }>();

    const byMonth = new Map(rows.map((r) => [r.month, num(r.amount)]));
    const chart: NonNullable<DashboardReport['sales_chart']> = [];
    for (let i = 5; i >= 0; i--) {
      const key = monthKey(addMonths(now, -i));
      chart.push({ month: key, amount: byMonth.get(key) ?? 0 });
    }
    return chart;
  }

  /* ======================== GET /reports/sales-chart ======================= */

  /**
   * ADR-14 — dashboard turnover chart for a selectable range. The same rules
   * as the dashboard `sales_chart`: a role without financial KPIs (OMBORCHI)
   * gets 403 (the dashboard omits the chart for it), SOTUVCHI sees only the
   * sales they created, cancelled orders are excluded. Like the dashboard
   * chart it is not warehouse-scoped (ADR-12 scoping concerns OMBORCHI only).
   */
  async salesChart(
    range: SalesChartRange, role: UserRole, userId: number, storeId: number | null, now: Date = new Date(),
  ): Promise<SalesChartReport> {
    if (!canSeeFinancialKpi(role)) {
      throw new ForbiddenException("Sotuv grafigi bu rol uchun mavjud emas");
    }
    const { periods, start } = chartBuckets(range, now);
    const bucket = CHART_BUCKET_SQL[range];
    const qb = this.orders
      .createQueryBuilder('o')
      .select(bucket, 'period')
      .addSelect('COALESCE(SUM(o.total_amount), 0)', 'amount')
      .where('o.store_id = :storeId', { storeId })
      .andWhere('o.status != :cancelled', { cancelled: OrderStatus.BEKOR_QILINGAN })
      .andWhere('o.created_at >= :start', { start })
      .groupBy(bucket);
    if (role === UserRole.SOTUVCHI) qb.andWhere('o.user_id = :ownerId', { ownerId: userId });
    const rows = await qb.getRawMany<{ period: string; amount: string }>();
    return { range, points: fillChartPoints(periods, rows) };
  }

  /** Ildiz kategoriyalar kesimida ulush, top 5 (brief: "ildiz kategoriyalar"). */
  private async buildCategoryShare(
    storeId: number | null,
    ownerId?: number,
  ): Promise<NonNullable<DashboardReport['category_share']>> {
    const qb = this.orderItems
      .createQueryBuilder('oi')
      .innerJoin('oi.order', 'o')
      .innerJoin('oi.product', 'p')
      .innerJoin('p.category', 'c')
      .leftJoin('c.parent', 'parent')
      .where('o.store_id = :storeId', { storeId })
      .andWhere('o.status != :cancelled', { cancelled: OrderStatus.BEKOR_QILINGAN })
      .select('COALESCE(parent.id, c.id)', 'root_id')
      .addSelect('COALESCE(parent.name, c.name)', 'root_name')
      .addSelect('SUM(oi.total_price)', 'amount')
      .groupBy('COALESCE(parent.id, c.id)')
      .addGroupBy('COALESCE(parent.name, c.name)');
    if (ownerId !== undefined) qb.andWhere('o.user_id = :ownerId', { ownerId });
    const rows = await qb.getRawMany<{ root_id: string; root_name: string; amount: string }>();

    const total = rows.reduce((sum, r) => sum + num(r.amount), 0);
    return rows
      .map((r) => ({ name: r.root_name, amount: num(r.amount), percent: sharePercent(num(r.amount), total) }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5);
  }

  /* =========================== GET /reports/sales ========================== */

  async sales(dto: SalesQueryDto, storeId: number | null, permissions: readonly string[]): Promise<SalesReport> {
    // `top_customers` names customers and their turnover: it follows `customers.read`.
    const canReadCustomers = holdsCustomersRead(permissions);
    const categoryIds = await this.descendantCategoryIds(dto.categoryId, storeId);

    // RET-08 — naqd oqimi `payments` jadvalidan to'g'ridan-to'g'ri, `orders`
    // orqali emas (filtrlar — sana `payments.paid_at`ga, ombor esa
    // `orders.warehouse_id`ga tegishli). `categoryId` bu yerga qo'llanmaydi —
    // to'lov aniq bir mahsulot/kategoriyaga bog'liq emas.
    const netCashFlow = await this.sumCashFlow(dto, storeId);

    const base = () => {
      const qb = this.orderItems
        .createQueryBuilder('oi')
        .innerJoin('oi.order', 'o')
        .innerJoin('oi.product', 'p')
        .where('o.store_id = :storeId', { storeId })
        .andWhere('o.status != :cancelled', { cancelled: OrderStatus.BEKOR_QILINGAN });

      if (dto.from) qb.andWhere('o.created_at >= :from', { from: `${dto.from}T00:00:00.000Z` });
      if (dto.to) qb.andWhere('o.created_at <= :to', { to: `${dto.to}T23:59:59.999Z` });
      if (dto.warehouseId) qb.andWhere('o.warehouse_id = :warehouseId', { warehouseId: dto.warehouseId });
      if (categoryIds) qb.andWhere('p.category_id IN (:...categoryIds)', { categoryIds });
      return qb;
    };

    const [totals, monthlyRaw, topProductsRaw, topCustomersRaw] = await Promise.all([
      base()
        .select(`COALESCE(SUM(${PRORATED_REVENUE_SQL}), 0)`, 'revenue')
        // DAT-02 — tarixiy tannarx: `oi.purchase_price` (sotuv paytida
        // muhrlangan qiymat), BUGUNGI `p.purchase_price` EMAS — aks holda
        // narx oshganda o'tmishdagi sotuvlar soxta "zararli" ko'rsatiladi.
        .addSelect('COALESCE(SUM(oi.quantity * oi.purchase_price), 0)', 'cost')
        .addSelect('COUNT(DISTINCT oi.order_id)', 'order_count')
        // POS-04 — soliq hisoboti uchun QQS yig'indisi. `oi.vat_amount`
        // MUHRLANGAN qiymat (DAT-02 `purchase_price` bilan bir xil snapshot
        // naqshi) — prorata EMAS, har bir qator o'zining QQS summasini olib keladi.
        .addSelect('COALESCE(SUM(oi.vat_amount), 0)', 'vat_total')
        .getRawOne<{ revenue: string; cost: string; order_count: string; vat_total: string }>(),
      base()
        .select("to_char(o.created_at, 'YYYY-MM')", 'month')
        .addSelect(`COALESCE(SUM(${PRORATED_REVENUE_SQL}), 0)`, 'revenue')
        .addSelect('COALESCE(SUM(oi.quantity * oi.purchase_price), 0)', 'cost')
        .groupBy("to_char(o.created_at, 'YYYY-MM')")
        .orderBy("to_char(o.created_at, 'YYYY-MM')", 'ASC')
        .getRawMany<{ month: string; revenue: string; cost: string }>(),
      base()
        .innerJoin('p.unit', 'unit')
        .select('p.id', 'product_id')
        .addSelect('p.name', 'name')
        .addSelect('unit.short_name', 'unit')
        .addSelect('SUM(oi.quantity)', 'quantity')
        .addSelect(`SUM(${PRORATED_REVENUE_SQL})`, 'revenue')
        .groupBy('p.id')
        .addGroupBy('p.name')
        .addGroupBy('unit.short_name')
        .orderBy('revenue', 'DESC')
        .addOrderBy('p.id', 'DESC')
        .limit(6)
        .getRawMany<{ product_id: string; name: string; unit: string; quantity: string; revenue: string }>(),
      canReadCustomers
        ? base()
            .innerJoin('o.customer', 'customer')
            .select('customer.id', 'customer_id')
            .addSelect('customer.full_name', 'full_name')
            .addSelect('COUNT(DISTINCT oi.order_id)', 'order_count')
            .addSelect(`SUM(${PRORATED_REVENUE_SQL})`, 'total')
            .groupBy('customer.id')
            .addGroupBy('customer.full_name')
            .orderBy('total', 'DESC')
            .addOrderBy('customer.id', 'DESC')
            .limit(6)
            .getRawMany<{ customer_id: string; full_name: string; order_count: string; total: string }>()
        : Promise.resolve([]),
    ]);

    const totalRevenue = num(totals?.revenue);
    const totalCost = num(totals?.cost);
    const orderCount = num(totals?.order_count);
    const vatTotal = num(totals?.vat_total);

    // "Sof foyda" o'zgarishini hisoblash uchun real tarixiy taqqoslash nuqtasi
    // yo'q (filtr oralig'i ixtiyoriy) — shuning uchun oylik taqsimotdan oxirgi
    // ikki oyni solishtiramiz, hisoblash mumkin bo'lganda haqiqiy qiymat.
    const sortedMonthly = [...monthlyRaw].sort((a, b) => a.month.localeCompare(b.month));
    const lastTwo = sortedMonthly.slice(-2);
    const previousMonthProfit = lastTwo.length === 2 ? num(lastTwo[0]!.revenue) - num(lastTwo[0]!.cost) : 0;
    const currentMonthProfit = lastTwo.length >= 1
      ? num(lastTwo[lastTwo.length - 1]!.revenue) - num(lastTwo[lastTwo.length - 1]!.cost)
      : 0;

    const report: SalesReport = {
      total_revenue: totalRevenue,
      order_count: orderCount,
      average_check: averageCheck(totalRevenue, orderCount),
      net_profit: netProfit(totalRevenue, totalCost),
      net_profit_delta: lastTwo.length === 2 ? percentDelta(previousMonthProfit, currentMonthProfit) : 0,
      net_cash_flow: netCashFlow,
      vat_total: vatTotal,
      monthly: sortedMonthly.map((r) => ({
        month: r.month,
        revenue: num(r.revenue),
        profit: netProfit(num(r.revenue), num(r.cost)),
      })),
      top_products: topProductsRaw.map((r) => ({
        product_id: Number(r.product_id),
        name: r.name,
        quantity: num(r.quantity),
        unit: r.unit,
        revenue: num(r.revenue),
      })),
      top_customers: topCustomersRaw.map((r) => ({
        customer_id: Number(r.customer_id),
        full_name: r.full_name,
        order_count: num(r.order_count),
        total: num(r.total),
      })),
    };
    if (!canReadCustomers) delete report.top_customers;
    return report;
  }

  /** `categoryId` + uning bevosita bolalari (mahsulotlar ro'yxati filtri bilan bir xil mantiq). */
  private async descendantCategoryIds(categoryId: number | undefined, storeId: number | null): Promise<number[] | undefined> {
    if (!categoryId) return undefined;
    const children = await this.categories.find({ where: { parent_id: categoryId, store_id: storeId ?? -1 } });
    return [categoryId, ...children.map((c) => c.id)];
  }

  /* ======================= GET /reports/top-products ======================= */

  /**
   * Berilgan davr bo'yicha eng ko'p sotilgan mahsulotlar — nom, sotilgan
   * miqdor, tushum. Agregatsiya SQL darajasida (`GROUP BY` + `LIMIT`),
   * butun `order_items` jadvali Node xotirasiga tortilmaydi
   * (ACCEPTANCE.md B-bo'lim, "To'liq API ruxsat matritsasi").
   *
   * `revenue` — chegirma hisobga olingan ("prorated") tushum, `sales()`
   * dagi `PRORATED_REVENUE_SQL` bilan bir xil mantiq (shu fayl boshidagi
   * izohga qarang) — top ro'yxat yig'indisi haqiqiy tushumdan oshmasligi
   * uchun.
   */
  async topProducts(dto: TopProductsQueryDto, storeId: number | null): Promise<TopProductRow[]> {
    const qb = this.orderItems
      .createQueryBuilder('oi')
      .innerJoin('oi.order', 'o')
      .innerJoin('oi.product', 'p')
      .innerJoin('p.unit', 'unit')
      .where('o.store_id = :storeId', { storeId })
      .andWhere('o.status != :cancelled', { cancelled: OrderStatus.BEKOR_QILINGAN });

    if (dto.from) qb.andWhere('o.created_at >= :from', { from: `${dto.from}T00:00:00.000Z` });
    if (dto.to) qb.andWhere('o.created_at <= :to', { to: `${dto.to}T23:59:59.999Z` });

    const rows = await qb
      .select('p.id', 'product_id')
      .addSelect('p.name', 'name')
      .addSelect('unit.short_name', 'unit')
      .addSelect('SUM(oi.quantity)', 'quantity')
      .addSelect(`SUM(${PRORATED_REVENUE_SQL})`, 'revenue')
      .groupBy('p.id')
      .addGroupBy('p.name')
      .addGroupBy('unit.short_name')
      .orderBy('revenue', 'DESC')
      .addOrderBy('p.id', 'DESC')
      .limit(dto.limit ?? 10)
      .getRawMany<{ product_id: string; name: string; unit: string; quantity: string; revenue: string }>();

    return rows.map((r) => ({
      product_id: Number(r.product_id),
      name: r.name,
      unit: r.unit,
      quantity: num(r.quantity),
      revenue: num(r.revenue),
    }));
  }

  /* ============================= GET /reports/abc ============================ */

  /**
   * ADR-17 — ABC (Pareto) analysis over sale lines. Days are Asia/Tashkent
   * (`from` 00:00 inclusive .. day after `to` 00:00 exclusive), cancelled
   * orders are excluded, revenue is the prorated one (see `PRORATED_REVENUE_SQL`)
   * and profit = revenue - quantity * the sale-time `oi.purchase_price`.
   * `metric=profit` needs `reports.stock` (cost analysis), `dimension=customer`
   * needs `customers.read`; otherwise 403. Customers: orders without a
   * customer are not part of that dimension. Not paginated.
   */
  async abc(dto: AbcQueryDto, storeId: number | null, permissions: readonly string[]): Promise<AbcReport> {
    const aShare = dto.aShare ?? ABC_DEFAULT_A_SHARE;
    const bShare = dto.bShare ?? ABC_DEFAULT_B_SHARE;
    if (!isValidAbcThresholds(aShare, bShare)) {
      throw new BadRequestException("Chegaralar 0 < aShare < bShare <= 100 shartini bajarishi kerak");
    }
    if (dto.from > dto.to) throw new BadRequestException("'from' sanasi 'to' dan keyin bo'lishi mumkin emas");
    if (dto.metric === 'profit' && !permissions.includes('reports.stock')) {
      throw new ForbiddenException("Foyda bo'yicha ABC tannarx tahlilini ko'rish huquqini talab qiladi");
    }
    if (dto.dimension === 'customer' && !holdsCustomersRead(permissions)) {
      throw new ForbiddenException("Mijozlar bo'yicha ABC mijozlarni ko'rish huquqini talab qiladi");
    }

    const start = new Date(`${dto.from}T00:00:00+05:00`);
    const endDay = new Date(`${dto.to}T00:00:00Z`);
    endDay.setUTCDate(endDay.getUTCDate() + 1);
    const end = new Date(`${endDay.toISOString().slice(0, 10)}T00:00:00+05:00`);

    const qb = this.orderItems
      .createQueryBuilder('oi')
      .innerJoin('oi.order', 'o')
      .innerJoin('oi.product', 'p')
      .where('o.store_id = :storeId', { storeId })
      .andWhere('o.status != :cancelled', { cancelled: OrderStatus.BEKOR_QILINGAN })
      .andWhere('o.created_at >= :start', { start })
      .andWhere('o.created_at < :end', { end });
    if (dto.warehouseId) qb.andWhere('o.warehouse_id = :warehouseId', { warehouseId: dto.warehouseId });

    if (dto.dimension === 'product') {
      qb.select('p.id', 'id').addSelect('p.name', 'name').groupBy('p.id').addGroupBy('p.name');
    } else if (dto.dimension === 'category') {
      // LEFT JOIN: a product without a category (impossible today, `category_id` is NOT NULL) would
      // still be counted, under "Kategoriyasiz", instead of silently dropping out of the total.
      qb.leftJoin('p.category', 'c')
        .select('COALESCE(c.id, 0)', 'id').addSelect("COALESCE(c.name, 'Kategoriyasiz')", 'name')
        .groupBy('c.id').addGroupBy('c.name');
    } else {
      qb.innerJoin('o.customer', 'customer')
        .select('customer.id', 'id').addSelect('customer.full_name', 'name')
        .groupBy('customer.id').addGroupBy('customer.full_name');
    }
    const valueSql = {
      revenue: `SUM(${PRORATED_REVENUE_SQL})`,
      profit: `SUM(${PRORATED_REVENUE_SQL}) - SUM(oi.quantity * oi.purchase_price)`,
      quantity: 'SUM(oi.quantity)',
    }[dto.metric];
    qb.addSelect(`COALESCE(${valueSql}, 0)`, 'value');

    const rows = await qb.getRawMany<{ id: string; name: string; value: string }>();
    const result = classifyAbc(
      rows.map((r) => ({ key: String(r.id), id: Number(r.id), name: r.name, value: num(r.value) })),
      aShare,
      bShare,
    );
    return {
      dimension: dto.dimension,
      metric: dto.metric,
      from: dto.from,
      to: dto.to,
      a_share: aShare,
      b_share: bShare,
      ...result,
    };
  }

  /* =========================== GET /reports/stock =========================== */

  async stock(storeId: number | null): Promise<StockReport> {
    const [totalValueRow, byWarehouseRaw, byCategoryRaw, criticalRaw] = await Promise.all([
      this.stockRepo
        .createQueryBuilder('s')
        .innerJoin('s.product', 'p')
        .where('s.store_id = :storeId', { storeId })
        .select('COALESCE(SUM(s.quantity * p.purchase_price), 0)', 'value')
        .getRawOne<{ value: string }>(),
      this.stockRepo
        .createQueryBuilder('s')
        .innerJoin('s.product', 'p')
        .innerJoin('s.warehouse', 'w')
        .where('s.store_id = :storeId', { storeId })
        .select('w.id', 'warehouse_id')
        .addSelect('w.name', 'name')
        .addSelect('COUNT(DISTINCT s.product_id)', 'product_count')
        .addSelect('COALESCE(SUM(s.quantity * p.purchase_price), 0)', 'value')
        .groupBy('w.id')
        .addGroupBy('w.name')
        .orderBy('w.id', 'ASC')
        .getRawMany<{ warehouse_id: string; name: string; product_count: string; value: string }>(),
      this.stockRepo
        .createQueryBuilder('s')
        .innerJoin('s.product', 'p')
        .innerJoin('p.category', 'c')
        .where('s.store_id = :storeId', { storeId })
        .select('c.id', 'category_id')
        .addSelect('c.name', 'name')
        .addSelect('COUNT(DISTINCT s.product_id)', 'product_count')
        .addSelect('COALESCE(SUM(s.quantity * p.purchase_price), 0)', 'value')
        .groupBy('c.id')
        .addGroupBy('c.name')
        .orderBy('value', 'DESC')
        .getRawMany<{ category_id: string; name: string; product_count: string; value: string }>(),
      this.stockRepo
        .createQueryBuilder('s')
        .innerJoin('s.product', 'p')
        .innerJoin('s.warehouse', 'w')
        .innerJoin('p.unit', 'unit')
        .where('s.store_id = :storeId', { storeId })
        .andWhere(CRITICAL_STOCK_SQL)
        .select('p.id', 'product_id')
        .addSelect('p.name', 'name')
        .addSelect('p.sku', 'sku')
        .addSelect('w.name', 'warehouse_name')
        .addSelect('s.quantity', 'quantity')
        .addSelect('p.min_stock', 'min_stock')
        .addSelect('unit.short_name', 'unit')
        .orderBy('s.quantity / p.min_stock', 'ASC')
        .getRawMany<{
          product_id: string; name: string; sku: string; warehouse_name: string;
          quantity: string; min_stock: string; unit: string;
        }>(),
    ]);

    return {
      total_value: num(totalValueRow?.value),
      by_warehouse: byWarehouseRaw.map((r) => ({
        warehouse_id: Number(r.warehouse_id),
        name: r.name,
        product_count: num(r.product_count),
        value: num(r.value),
      })),
      by_category: byCategoryRaw.map((r) => ({
        category_id: Number(r.category_id),
        name: r.name,
        product_count: num(r.product_count),
        value: num(r.value),
      })),
      critical: criticalRaw.map((r) => ({
        product_id: Number(r.product_id),
        name: r.name,
        sku: r.sku,
        warehouse_name: r.warehouse_name,
        quantity: num(r.quantity),
        min_stock: num(r.min_stock),
        unit: r.unit,
      })),
    };
  }
}
