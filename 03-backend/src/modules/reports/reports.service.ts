import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { CRITICAL_STOCK_SQL } from '../../common/index.js';
import { Not, Repository } from 'typeorm';
import { Category, Order, OrderItem, OrderStatus, Stock } from '../../database/entities/index.js';
import { averageCheck, netProfit, percentDelta, sharePercent } from './report-math.util.js';
import type { SalesQueryDto } from './dto/sales-query.dto.js';
import type { DashboardReport, SalesReport, StockReport } from './report.types.js';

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
  ) {}

  /* ======================== GET /reports/dashboard ======================== */

  async dashboard(): Promise<DashboardReport> {
    const now = new Date();
    const monthStart = startOfMonth(now);
    const nextMonthStart = addMonths(now, 1);
    const prevMonthStart = addMonths(now, -1);

    const [
      currentSales, previousSales,
      activeCustomers, activeThisMonth, activeLastMonth,
      lowStockCount, lowStockItems,
      unpaidAmount,
      salesChart, categoryShare,
      recentOrders,
    ] = await Promise.all([
      this.sumOrderTotals(monthStart, nextMonthStart),
      this.sumOrderTotals(prevMonthStart, monthStart),
      this.countDistinctCustomers(),
      this.countDistinctCustomers(monthStart, nextMonthStart),
      this.countDistinctCustomers(prevMonthStart, monthStart),
      this.countCriticalProducts(),
      this.listLowStockItems(5),
      this.sumUnpaid(),
      this.buildSalesChart(now),
      this.buildCategoryShare(),
      this.orders.find({
        where: { status: Not(OrderStatus.BEKOR_QILINGAN) },
        relations: { customer: true, warehouse: true, user: true },
        order: { created_at: 'DESC' },
        take: 5,
      }),
    ]);

    return {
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
      recent_orders: recentOrders,
      low_stock_items: lowStockItems,
    };
  }

  private async sumOrderTotals(start: Date, end: Date): Promise<number> {
    const row = await this.orders
      .createQueryBuilder('o')
      .select('COALESCE(SUM(o.total_amount), 0)', 'sum')
      .where('o.status != :cancelled', { cancelled: OrderStatus.BEKOR_QILINGAN })
      .andWhere('o.created_at >= :start', { start })
      .andWhere('o.created_at < :end', { end })
      .getRawOne<{ sum: string }>();
    return num(row?.sum);
  }

  private async countDistinctCustomers(start?: Date, end?: Date): Promise<number> {
    const qb = this.orders
      .createQueryBuilder('o')
      .select('COUNT(DISTINCT o.customer_id)', 'count')
      .where('o.status != :cancelled', { cancelled: OrderStatus.BEKOR_QILINGAN });
    if (start) qb.andWhere('o.created_at >= :start', { start });
    if (end) qb.andWhere('o.created_at < :end', { end });
    const row = await qb.getRawOne<{ count: string }>();
    return num(row?.count);
  }

  /**
   * Mahsulot kritik hisoblanadi, agar kamida bitta omborda
   * `quantity <= min_stock` bo'lsa (brief 5.7). `min_stock <= 0` bo'lsa
   * chegara belgilanmagan deb hisoblanadi va hech qachon kritik bo'lmaydi —
   * `low_stock_count` va `low_stock_items` shu MANTIQ bilan hisoblanadi, ikki
   * xil qoida ishlatilmaydi (2-bosqichda aynan shu nomuvofiqlik xato
   * sifatida topilgan edi).
   */
  private async countCriticalProducts(): Promise<number> {
    const row = await this.stockRepo
      .createQueryBuilder('s')
      .innerJoin('s.product', 'p')
      .select('COUNT(DISTINCT s.product_id)', 'count')
      .where(CRITICAL_STOCK_SQL)
      .getRawOne<{ count: string }>();
    return num(row?.count);
  }

  private async listLowStockItems(limit: number): Promise<DashboardReport['low_stock_items']> {
    const rows = await this.stockRepo
      .createQueryBuilder('s')
      .innerJoin('s.product', 'p')
      .innerJoin('s.warehouse', 'w')
      .innerJoin('p.unit', 'unit')
      .where(CRITICAL_STOCK_SQL)
      .select('s.product_id', 'product_id')
      .addSelect('p.name', 'product_name')
      .addSelect('w.name', 'warehouse_name')
      .addSelect('s.quantity', 'quantity')
      .addSelect('p.min_stock', 'min_stock')
      .addSelect('unit.short_name', 'unit')
      // Eng kritiklari (qoldiq/chegara nisbati eng kichik) birinchi.
      .orderBy('s.quantity / p.min_stock', 'ASC')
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

  private async sumUnpaid(): Promise<number> {
    const row = await this.orders
      .createQueryBuilder('o')
      .select('COALESCE(SUM(o.total_amount - o.paid_amount), 0)', 'sum')
      .where('o.status != :cancelled', { cancelled: OrderStatus.BEKOR_QILINGAN })
      .getRawOne<{ sum: string }>();
    return num(row?.sum);
  }

  /** Oxirgi 6 oy (joriy oy bilan birga), bekor qilinganlarsiz. */
  private async buildSalesChart(now: Date): Promise<DashboardReport['sales_chart']> {
    const chartStart = startOfMonth(addMonths(now, -5));
    const rows = await this.orders
      .createQueryBuilder('o')
      .select("to_char(o.created_at, 'YYYY-MM')", 'month')
      .addSelect('COALESCE(SUM(o.total_amount), 0)', 'amount')
      .where('o.status != :cancelled', { cancelled: OrderStatus.BEKOR_QILINGAN })
      .andWhere('o.created_at >= :chartStart', { chartStart })
      .groupBy("to_char(o.created_at, 'YYYY-MM')")
      .getRawMany<{ month: string; amount: string }>();

    const byMonth = new Map(rows.map((r) => [r.month, num(r.amount)]));
    const chart: DashboardReport['sales_chart'] = [];
    for (let i = 5; i >= 0; i--) {
      const key = monthKey(addMonths(now, -i));
      chart.push({ month: key, amount: byMonth.get(key) ?? 0 });
    }
    return chart;
  }

  /** Ildiz kategoriyalar kesimida ulush, top 5 (brief: "ildiz kategoriyalar"). */
  private async buildCategoryShare(): Promise<DashboardReport['category_share']> {
    const rows = await this.orderItems
      .createQueryBuilder('oi')
      .innerJoin('oi.order', 'o')
      .innerJoin('oi.product', 'p')
      .innerJoin('p.category', 'c')
      .leftJoin('c.parent', 'parent')
      .where('o.status != :cancelled', { cancelled: OrderStatus.BEKOR_QILINGAN })
      .select('COALESCE(parent.id, c.id)', 'root_id')
      .addSelect('COALESCE(parent.name, c.name)', 'root_name')
      .addSelect('SUM(oi.total_price)', 'amount')
      .groupBy('COALESCE(parent.id, c.id)')
      .addGroupBy('COALESCE(parent.name, c.name)')
      .getRawMany<{ root_id: string; root_name: string; amount: string }>();

    const total = rows.reduce((sum, r) => sum + num(r.amount), 0);
    return rows
      .map((r) => ({ name: r.root_name, amount: num(r.amount), percent: sharePercent(num(r.amount), total) }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5);
  }

  /* =========================== GET /reports/sales ========================== */

  async sales(dto: SalesQueryDto): Promise<SalesReport> {
    const categoryIds = await this.descendantCategoryIds(dto.categoryId);

    const base = () => {
      const qb = this.orderItems
        .createQueryBuilder('oi')
        .innerJoin('oi.order', 'o')
        .innerJoin('oi.product', 'p')
        .where('o.status != :cancelled', { cancelled: OrderStatus.BEKOR_QILINGAN });

      if (dto.from) qb.andWhere('o.created_at >= :from', { from: `${dto.from}T00:00:00.000Z` });
      if (dto.to) qb.andWhere('o.created_at <= :to', { to: `${dto.to}T23:59:59.999Z` });
      if (dto.warehouseId) qb.andWhere('o.warehouse_id = :warehouseId', { warehouseId: dto.warehouseId });
      if (categoryIds) qb.andWhere('p.category_id IN (:...categoryIds)', { categoryIds });
      return qb;
    };

    const [totals, monthlyRaw, topProductsRaw, topCustomersRaw] = await Promise.all([
      base()
        .select(`COALESCE(SUM(${PRORATED_REVENUE_SQL}), 0)`, 'revenue')
        .addSelect('COALESCE(SUM(oi.quantity * p.purchase_price), 0)', 'cost')
        .addSelect('COUNT(DISTINCT oi.order_id)', 'order_count')
        .getRawOne<{ revenue: string; cost: string; order_count: string }>(),
      base()
        .select("to_char(o.created_at, 'YYYY-MM')", 'month')
        .addSelect(`COALESCE(SUM(${PRORATED_REVENUE_SQL}), 0)`, 'revenue')
        .addSelect('COALESCE(SUM(oi.quantity * p.purchase_price), 0)', 'cost')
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
        .limit(6)
        .getRawMany<{ product_id: string; name: string; unit: string; quantity: string; revenue: string }>(),
      base()
        .innerJoin('o.customer', 'customer')
        .select('customer.id', 'customer_id')
        .addSelect('customer.full_name', 'full_name')
        .addSelect('COUNT(DISTINCT oi.order_id)', 'order_count')
        .addSelect(`SUM(${PRORATED_REVENUE_SQL})`, 'total')
        .groupBy('customer.id')
        .addGroupBy('customer.full_name')
        .orderBy('total', 'DESC')
        .limit(6)
        .getRawMany<{ customer_id: string; full_name: string; order_count: string; total: string }>(),
    ]);

    const totalRevenue = num(totals?.revenue);
    const totalCost = num(totals?.cost);
    const orderCount = num(totals?.order_count);

    // "Sof foyda" o'zgarishini hisoblash uchun real tarixiy taqqoslash nuqtasi
    // yo'q (filtr oralig'i ixtiyoriy) — shuning uchun oylik taqsimotdan oxirgi
    // ikki oyni solishtiramiz, hisoblash mumkin bo'lganda haqiqiy qiymat.
    const sortedMonthly = [...monthlyRaw].sort((a, b) => a.month.localeCompare(b.month));
    const lastTwo = sortedMonthly.slice(-2);
    const previousMonthProfit = lastTwo.length === 2 ? num(lastTwo[0]!.revenue) - num(lastTwo[0]!.cost) : 0;
    const currentMonthProfit = lastTwo.length >= 1
      ? num(lastTwo[lastTwo.length - 1]!.revenue) - num(lastTwo[lastTwo.length - 1]!.cost)
      : 0;

    return {
      total_revenue: totalRevenue,
      order_count: orderCount,
      average_check: averageCheck(totalRevenue, orderCount),
      net_profit: netProfit(totalRevenue, totalCost),
      net_profit_delta: lastTwo.length === 2 ? percentDelta(previousMonthProfit, currentMonthProfit) : 0,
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
  }

  /** `categoryId` + uning bevosita bolalari (mahsulotlar ro'yxati filtri bilan bir xil mantiq). */
  private async descendantCategoryIds(categoryId?: number): Promise<number[] | undefined> {
    if (!categoryId) return undefined;
    const children = await this.categories.find({ where: { parent_id: categoryId } });
    return [categoryId, ...children.map((c) => c.id)];
  }

  /* =========================== GET /reports/stock =========================== */

  async stock(): Promise<StockReport> {
    const [totalValueRow, byWarehouseRaw, byCategoryRaw, criticalRaw] = await Promise.all([
      this.stockRepo
        .createQueryBuilder('s')
        .innerJoin('s.product', 'p')
        .select('COALESCE(SUM(s.quantity * p.purchase_price), 0)', 'value')
        .getRawOne<{ value: string }>(),
      this.stockRepo
        .createQueryBuilder('s')
        .innerJoin('s.product', 'p')
        .innerJoin('s.warehouse', 'w')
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
        .where(CRITICAL_STOCK_SQL)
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
