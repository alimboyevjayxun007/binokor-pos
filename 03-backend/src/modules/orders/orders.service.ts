import {
  BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository, SelectQueryBuilder } from 'typeorm';
import {
  Customer, DeliveryStatus, MovementReference, MovementType, Order, OrderItem, OrderStatus, Payment,
  PaymentMethod, PaymentType, PriceType, Product, ProductPrice, Stock, StockMovement, Unit,
  UnitConversion, User, UserRole, UserStore, Warehouse,
} from '../../database/entities/index.js';
import {
  addStableOrder, canSeeCustomerContact, canSeeCustomerContactForDelivery, canSeeMoney, computeLineVat, holdsCustomersRead,
  isWarehouseInScope, paginated, resolveOwnWarehouseIds, resolvePriceIncludesVat, resolveTierPrice, warehouseScopeSql,
  type AuthUser, type ListMeta,
} from '../../common/index.js';
import { FiscalService } from '../fiscal/fiscal.service.js';
import { CashShiftsService } from '../cash-shifts/cash-shifts.service.js';
import type {
  AddPaymentDto, AssignDeliveryDto, CreateOrderDto, CreateOrderItemDto, OrderQueryDto,
  UpdateOrderStatusDto,
} from './dto/order.dto.js';
import { formatOrderNumber } from './order-number.util.js';
import { computePaymentStatus } from './payment-status.util.js';
import { convertToBase } from './unit-conversion.util.js';
import { computeDueDate } from './due-date.util.js';
import { resolveSaleCashRegisterId } from './sale-register.util.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';

/* ===== Javobda ko'rsatiladigan qisqartirilgan bog'lanishlar ===== */

// `phone` ixtiyoriy — SEC-02/PII (ACCEPTANCE.md, B-bo'lim) bo'yicha OMBORCHI
// uchun `pickCustomer`da BUTUNLAY olib tashlanadi (`delete`, `null` emas),
// xuddi `CustomersService.withStats` qilgani kabi.
type CustomerBrief = Pick<Customer, 'id' | 'full_name' | 'type'> & { phone?: string | null };
/**
 * D3 — bitta buyurtma tafsilotida (`GET /orders/:id`) ishlatiladigan,
 * `address`li kengaytirilgan nusxa. RO'YXATDA (`CustomerBrief`,
 * `findAll`) ATAYLAB ISHLATILMAYDI — manzil hech qachon ro'yxatda
 * ko'rinmasligi kerak (ACCEPTANCE.md: "ro'yxatda PII hamon yashirin").
 */
type CustomerDetailBrief = CustomerBrief & { address?: string | null };
type WarehouseBrief = Pick<Warehouse, 'id' | 'name'>;
/** ADR-14 — the register a sale was rung up on (not money: visible to every role that sees the order). */
type CashRegisterBrief = { id: number; name: string };
type UserBrief = Pick<User, 'id' | 'full_name'>;
/**
 * DE-FIX band 1 (POS-02) — `mxik_code`/`barcode` chek qatorida kichik
 * shriftda ko'rsatilishi uchun qo'shildi (MXIK to'ldirilmagan bo'lsa
 * frontend ko'rsatmaydi — `ReceiptPrint.tsx`).
 */
type ProductBrief = Pick<Product, 'id' | 'name' | 'sku' | 'mxik_code' | 'barcode'> & { unit?: Unit };

// `Omit` orqali asl `customer`/`warehouse`/... maydonlari olib tashlanadi —
// aks holda intersection (`Order & {...}`) ikki tipni bitta maydonda
// birlashtirishga urinib, mos kelmaydigan tip xatosini berardi.
/**
 * Sotuvning javobga chiqadigan maydonlari.
 *
 * `Omit<Order, ...> & {...}` va `{ ...order }` spread o'rniga maydonlar aniq
 * sanab chiqilgan. Sabab: entity nusxasini spread qilish uning prototipini
 * yo'qotadi, natijada `class-transformer` dekoratorlari (`@Exclude()`)
 * ishlamay qoladi. Aniq moslashtirish qaysi ma'lumot tashqariga chiqishini
 * kodda ko'rinadigan qiladi.
 */
export interface OrderBase {
  id: number;
  order_number: string;
  customer_id: number;
  warehouse_id: number;
  user_id: number;
  status: Order['status'];
  /**
   * ADR-12 — `payment_status`, `subtotal`, `discount`, `total_amount`, `paid_amount`,
   * `due_date`, `vat_total` (and the item prices / `payments` below) are OMITTED
   * for OMBORCHI, who sees no money (`stripOrderMoney`).
   */
  payment_status?: Order['payment_status'];
  subtotal?: number;
  discount?: number;
  total_amount?: number;
  paid_amount?: number;
  note: string | null;
  /** RET-03 — nasiya to'lov muddati; to'liq to'langan sotuvda `null`. */
  due_date?: Date | null;
  /**
   * D3 — yetkazishga tayinlash (`orders.status` bilan ARALASHTIRILMAYDI).
   * Bu maydonlarning o'zi PII EMAS (ID/holat/vaqt) — ro'yxatda ham,
   * tafsilotda ham ko'rinadi. Faqat mijozning `phone`/`address`i kontekstli
   * ravishda cheklanadi (`pickCustomerDetail`ga qarang).
   */
  delivery_user_id: number | null;
  delivery_status: Order['delivery_status'];
  delivery_assigned_at: Date | null;
  delivery_completed_at: Date | null;
  /** POS-04 — SUM(order_items.vat_amount) snapshot (soliq hisoboti uchun). */
  vat_total?: number;
  /** POS-05 — fiskal holat (`FiscalService.handleNewOrder` sotuv yaratilgandan keyin yangilaydi). */
  fiscal_status: Order['fiscal_status'];
  /** ADR-14 — set by the server from the seller's own open register shift; `null` otherwise. */
  cash_register_id: number | null;
  cash_register: CashRegisterBrief | null;
  created_at: Date;
  updated_at: Date;
}

export interface OrderListItem extends OrderBase {
  customer?: CustomerBrief;
  warehouse?: WarehouseBrief;
  user?: UserBrief;
  delivery_user?: UserBrief;
  item_count: number;
}

export interface OrderItemDetail {
  id: number;
  order_id: number;
  product_id: number;
  quantity: number;
  /** RET-01 — sotuv paytida kassir TANLAGAN birlik (`unit_conversions`ga qarang). */
  unit_id: number;
  unit?: Unit;
  unit_price?: number;
  /**
   * DE-FIX band 3 — mijoz narx toifasi bo'yicha avtomatik hisoblangan
   * "standart" narx. `unit_price !== list_price` — kassir qo'lda
   * o'zgartirgan (`PRICE_OVERRIDE` audit yozuvi yaratilgan).
   */
  list_price?: number;
  total_price?: number;
  /** POS-04 — sotuv paytidagi QQS stavkasi (snapshot, keyin o'zgarmaydi). */
  vat_percent: number;
  /** POS-04 — `total_price` ichidagi/ustidagi QQS summasi (snapshot). */
  vat_amount?: number;
  product?: ProductBrief;
}

export interface PaymentDetail {
  id: number;
  order_id: number;
  amount: number;
  method: Payment['method'];
  type: Payment['type'];
  user_id: number;
  paid_at: Date;
  note: string | null;
  user?: UserBrief;
}

export interface OrderDetail extends OrderBase {
  customer?: CustomerDetailBrief;
  warehouse?: WarehouseBrief;
  user?: UserBrief;
  delivery_user?: UserBrief;
  items?: OrderItemDetail[];
  payments?: PaymentDetail[];
}

/** Sotuv entity'sidan javob maydonlarini ko'chiradi. */
function pickOrder(order: Order): OrderBase {
  return {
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
    due_date: order.due_date,
    delivery_user_id: order.delivery_user_id,
    delivery_status: order.delivery_status,
    delivery_assigned_at: order.delivery_assigned_at,
    delivery_completed_at: order.delivery_completed_at,
    vat_total: order.vat_total,
    fiscal_status: order.fiscal_status,
    cash_register_id: order.cash_register_id ?? null,
    cash_register: order.cash_register ? { id: order.cash_register.id, name: order.cash_register.name } : null,
    created_at: order.created_at,
    updated_at: order.updated_at,
  };
}

/** ADR-12 — removes every money field of an order (the caller sees no money). */
function stripOrderMoney<T extends OrderBase>(base: T): T {
  delete base.payment_status;
  delete base.subtotal;
  delete base.discount;
  delete base.total_amount;
  delete base.paid_amount;
  delete base.due_date;
  delete base.vat_total;
  return base;
}

interface PreparedLine {
  product: Product;
  stock: Stock;
  /** Kassir TANLAGAN birlikdagi miqdor (`order_items.quantity`da shu saqlanadi). */
  quantity: number;
  /** RET-01 — tanlangan birlik (berilmasa `product.base_unit_id`). */
  unitId: number;
  /** RET-01 — `quantity * factor_to_base`: bazaviy birlikdagi, qoldiqdan ayiriladigan miqdor. */
  baseQuantity: number;
  /** Tanlangan birlik uchun narx (RET-02 bo'yicha avtomatik hisoblangan yoki kassir bergan). */
  unitPrice: number;
  /**
   * DE-FIX band 3 — mijoz narx toifasi bo'yicha avtomatik hisoblangan
   * "standart" narx (tanlangan birlikka o'tkazilgan). `unitPrice` bundan
   * farq qilsa — kassir qo'lda o'zgartirgan (`PRICE_OVERRIDE` audit).
   * DOIM hisoblanadi (kassir narx bergan-bermaganidan qat'iy nazar) —
   * aks holda solishtirish uchun hech narsa bo'lmaydi.
   */
  listPrice: number;
}

/** `product_id` + `unit_id` bo'yicha birlashtirilgan savat qatori (brief 5-bo'lim, 3-qoida). */
interface MergedLine {
  product_id: number;
  /** RET-01 — berilmagan bo'lsa `undefined` (bazaviy birlik `resolveUnitAndFactor`da aniqlanadi). */
  unit_id?: number;
  quantity: number;
  unit_price?: number;
}

/** Pulni 2, miqdorni 3 kasr xonaga yaxlitlaydi — IEEE-754 suzuvchi nuqta xatolarining oldini oladi. */
const round2 = (value: number): number => Math.round(value * 100) / 100;
const round3 = (value: number): number => Math.round(value * 1000) / 1000;

/**
 * Bir xil `product_id` + `unit_id` juftligi bilan kelgan qatorlarni
 * birlashtiradi (miqdorlar qo'shiladi).
 *
 * RET-01 — birlashtirish KALITI endi faqat `product_id` emas: bitta sotuvda
 * bir mahsulot HAR XIL birlikda (masalan "4 qop" + alohida "1 tonna") kelsa,
 * ularni birlashtirib bo'lmaydi — har biri alohida `order_items` qatoriga
 * aylanadi (narxi ham, bazaviy birlikka konvertatsiyasi ham boshqacha).
 */
function mergeOrderItems(items: CreateOrderItemDto[]): MergedLine[] {
  const merged = new Map<string, MergedLine>();
  for (const item of items) {
    const key = `${item.product_id}:${item.unit_id ?? ''}`;
    const existing = merged.get(key);
    if (existing) {
      existing.quantity += item.quantity;
      if (existing.unit_price === undefined) existing.unit_price = item.unit_price;
    } else {
      merged.set(key, {
        product_id: item.product_id,
        unit_id: item.unit_id,
        quantity: item.quantity,
        unit_price: item.unit_price,
      });
    }
  }
  return [...merged.values()];
}

@Injectable()
export class OrdersService {
  constructor(
    @InjectRepository(Order) private readonly orders: Repository<Order>,
    @InjectRepository(OrderItem) private readonly orderItems: Repository<OrderItem>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(UserStore) private readonly userStores: Repository<UserStore>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly auditLogs: AuditLogsService,
    // POS-05 — `FiscalModule` `@Global()` (`fiscal.module.ts` izohiga
    // qarang), shuning uchun `orders.module.ts`ga qo'shimcha `imports`
    // yozmasdan shu yerda inject qilinadi. IXTIYORIY (`?`) — DI konteynerida
    // DOIM mavjud (ilova shu bilan ishga tushadi), lekin `orders.service.spec.ts`
    // kabi `new OrdersService(...)` orqali QO'LDA quriladigan testlar buni
    // uzatmaydi; shunday holatda fiskal chaqiruvlar jim o'tkazib yuboriladi
    // (pastdagi `?.`) — bu testlar fiskal oqimni sinamaydi.
    private readonly fiscalService?: FiscalService,
    // POS-03 — `CashShiftsModule` ham `@Global()` (`cash-shifts.module.ts`
    // izohiga qarang), `fiscalService` bilan BIR XIL naqsh: IXTIYORIY (`?`),
    // `new OrdersService(...)` orqali qo'lda qurilgan eski testlarda bu
    // tekshiruv jim o'tkazib yuboriladi (`CASH_SHIFT_REQUIRED` standart
    // `false` bo'lgani uchun baribir regress yo'q).
    private readonly cashShiftsService?: CashShiftsService,
  ) {}

  async findAll(query: OrderQueryDto, currentUser: AuthUser): Promise<{ data: OrderListItem[]; meta: ListMeta }> {
    const role = currentUser.role;
    const qb = this.orders
      .createQueryBuilder('o')
      .leftJoinAndSelect('o.customer', 'customer')
      .leftJoinAndSelect('o.warehouse', 'warehouse')
      .leftJoinAndSelect('o.user', 'user')
      .leftJoinAndSelect('o.delivery_user', 'delivery_user')
      .leftJoinAndSelect('o.cash_register', 'cash_register')
      // MT-02/MT-03 — `storeId` FAQAT tokendan.
      .where('o.store_id = :storeId', { storeId: currentUser.storeId });
    // ADR-12 — OMBORCHI sees only the orders of the warehouses he manages and no money.
    const scope = await resolveOwnWarehouseIds(this.dataSource.manager, currentUser);
    // An order assigned to him for delivery stays visible whatever its warehouse.
    if (scope !== null) {
      qb.andWhere(`(${warehouseScopeSql('o.warehouse_id', scope)} OR o.delivery_user_id = :scopeUserId)`, {
        scopeUserId: currentUser.id,
      });
    }
    const withMoney = canSeeMoney(role);
    this.applyFilters(qb, query, withMoney);

    const total = await qb.getCount();

    qb.orderBy('o.created_at', 'DESC').offset(query.skip).limit(query.limit);
    addStableOrder(qb, 'o.id', 'DESC');
    const rows = await qb.getMany();

    const itemCounts = await this.itemCountsFor(rows.map((row) => row.id));
    // D3 — RO'YXATDA PII HAMON YASHIRIN: shu yerda doim `pickCustomer`
    // (faqat `role` asosida, kontekstli yetkazish istisnosiz) ishlatiladi —
    // `address` umuman yo'q, `phone` OMBORCHI uchun BUTUNLAY olib tashlanadi,
    // hatto shu buyurtma unga tayinlangan bo'lsa ham. Istisno faqat
    // `findOne`/`loadDetail` orqali BITTA buyurtma tafsilotida ishlaydi.
    const data: OrderListItem[] = rows.map((order) => ({
      ...(withMoney ? pickOrder(order) : stripOrderMoney(pickOrder(order))),
      customer: order.customer ? this.pickCustomer(order.customer, role, currentUser.permissions) : undefined,
      warehouse: order.warehouse ? this.pickWarehouse(order.warehouse) : undefined,
      user: order.user ? this.pickUser(order.user) : undefined,
      delivery_user: order.delivery_user ? this.pickUser(order.delivery_user) : undefined,
      item_count: itemCounts.get(order.id) ?? 0,
    }));

    return paginated(data, total, query);
  }

  /**
   * D3 — `currentUser` to'liq (faqat `role` emas) kerak: kontekstli PII
   * istisnosi (`pickCustomerDetail`) `order.delivery_user_id ===
   * currentUser.id` solishtirishini talab qiladi (OMBORCHI o'ziga
   * tayinlangan sotuvni ko'rayotganini aniqlash uchun).
   */
  async findOne(id: number, currentUser: AuthUser): Promise<OrderDetail> {
    const detail = await this.loadDetail(this.dataSource.manager, id, currentUser);
    // ADR-12 — an order of a foreign warehouse does not exist for the keeper (404).
    const scope = await resolveOwnWarehouseIds(this.dataSource.manager, currentUser);
    if (!isWarehouseInScope(scope, detail.warehouse_id) && detail.delivery_user_id !== currentUser.id) {
      throw new NotFoundException('Sotuv topilmadi');
    }
    return detail;
  }

  /** `POST /orders` — brief 5-bo'lim, 1-9 qoidalar. Hammasi bitta tranzaksiyada. */
  async create(dto: CreateOrderDto, currentUser: AuthUser): Promise<OrderDetail> {
    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException("Savat bo'sh — kamida bitta mahsulot qo'shing");
    }

    // POS-05 — `FISCAL_ENFORCEMENT=BLOCK` + kalitsiz holatda yangi sotuv
    // HECH NARSA YOZILMASDAN to'xtatiladi (503). Tranzaksiyadan OLDIN —
    // ko'rish/bekor qilish/to'lov bloklanmaydi, FAQAT yangi sotuv.
    await this.fiscalService?.assertOrderCreationAllowed();

    // POS-03 — `CASH_SHIFT_REQUIRED=true` bo'lsa, naqd to'lovli YANGI
    // sotuv uchun shu omborda ochiq kassa smenasi majburiy (standart
    // `false` — regress yo'q, boshqa to'lov usullari hech qachon
    // tekshirilmaydi, chunki ular jonli kassa naqd qoldig'iga ta'sir qilmaydi).
    if (dto.payment?.method === PaymentMethod.NAQD) {
      await this.cashShiftsService?.assertCashSaleAllowed(dto.warehouse_id, currentUser.storeId, currentUser.id);
    }

    const detail = await this.dataSource.transaction(async (manager) => {
      // RET-03 — POYGA HOLATI: ikki kassir bir vaqtda bir xil mijozga nasiya
      // sotuv yaratsa, ikkisi ham `customer.debt`ni YANGILANMAGAN holatda
      // o'qib, ikkisi ham qarz limiti tekshiruvidan muvaffaqiyatli o'tishi
      // mumkin edi (har biri alohida limitdan past bo'lsa ham, YIG'INDISI
      // oshib ketadi) — Postgres standart READ COMMITTED izolyatsiyasida
      // oddiy `findOne` bunga qarshi himoyasiz. `Stock` qatori qanday
      // `pessimistic_write` bilan qulflanadi (pastga qarang), xuddi shunday
      // mijoz qatori ham qulflanadi: ikkinchi parallel tranzaksiya birinchisi
      // COMMIT/ROLLBACK bo'lgunicha shu yerda to'xtab turadi, shundan keyin
      // esa ALLAQACHON YANGILANGAN `debt`ni o'qiydi — limit tekshiruvi
      // haqiqatan ketma-ket (serial) bo'ladi. Haqiqiy parallel sinov bilan
      // tasdiqlangan (10 parallel nasiya, limit 100_000, har biri 30_000 —
      // qulflashsiz 10/10 o'tib ketardi, jami qarz 300_000; qulflash bilan
      // faqat limitga sig'adigan sotuvlar o'tadi).
      const storeId = currentUser.storeId!;
      const customer = await manager
        .getRepository(Customer)
        .createQueryBuilder('c')
        .setLock('pessimistic_write')
        .where('c.id = :id', { id: dto.customer_id })
        .andWhere('c.store_id = :storeId', { storeId })
        .getOne();
      if (!customer) throw new NotFoundException('Mijoz topilmadi');

      const warehouse = await manager.findOne(Warehouse, { where: { id: dto.warehouse_id, store_id: storeId } });
      if (!warehouse) throw new NotFoundException('Ombor topilmadi');

      const mergedLines = mergeOrderItems(dto.items);

      // 4) Qoldiqni tekshirish — YOZISHDAN OLDIN, hamma qatorlar uchun.
      // Birorta qator yetarli bo'lmasa — shu yerda tashlanadi va butun
      // tranzaksiya (hali hech narsa yozilmagan) bekor bo'ladi.
      //
      // RET-01 — har bir qator uchun TANLANGAN birlik (`line.unit_id`,
      // berilmasa `product.base_unit_id`) `unit_conversions.factor_to_base`
      // orqali BAZAVIY birlikka aylantiriladi (`convertToBase`); qoldiq
      // tekshiruvi/ayirilishi doim shu bazaviy miqdorda. RET-02 — narx
      // berilmagan bo'lsa, mijoz `price_type`iga mos `product_prices`
      // (fallback `sale_price`) bazaviy birlik narxidan TANLANGAN birlik
      // narxiga aylantiriladi (`basePrice * factor`).
      const prepared: PreparedLine[] = [];
      for (const line of mergedLines) {
        const product = await manager.findOne(Product, { where: { id: line.product_id, store_id: storeId } });
        // MT-03 (ACCEPTANCE-2.md) — `customer_id`/`warehouse_id` kabi,
        // boshqa do'konning (yoki umuman mavjud bo'lmagan) mahsuloti ham
        // 404 ("topilmadi") qaytaradi, 400 EMAS — tenant chegarasida
        // "mavjudligini oshkor qilmaslik" qoidasi BIR XIL uchligiga
        // (customer/warehouse/product) izchil qo'llanadi. Avval bu yerda
        // BadRequestException (400) edi — shu uchlikning qolgan ikkisidan
        // (404) farq qilib, boshqa do'kon mahsulotini "topilmadi" emas,
        // "noto'g'ri so'rov" sifatida ko'rsatardi.
        if (!product) throw new NotFoundException(`Mahsulot topilmadi: ID ${line.product_id}`);

        const { unitId, factor } = await this.resolveUnitFactor(manager, product, line.unit_id);
        const baseQuantity = convertToBase(line.quantity, factor);

        const stock = await manager
          .getRepository(Stock)
          .createQueryBuilder('s')
          .setLock('pessimistic_write')
          .where('s.product_id = :productId', { productId: product.id })
          .andWhere('s.warehouse_id = :warehouseId', { warehouseId: warehouse.id })
          .getOne();

        const available = stock?.quantity ?? 0;
        if (available < baseQuantity) {
          throw new ConflictException(`Omborda yetarli qoldiq yo'q: ${product.name}`);
        }

        // DE-FIX band 3 — "standart" narx DOIM hisoblanadi (kassir narx
        // bergan-bermaganidan qat'iy nazar), aks holda keyinroq
        // "o'zgartirilganmi" solishtirish uchun ma'lumot bo'lmaydi.
        const basePrice = await this.resolveBasePrice(manager, product, customer.price_type);
        const listPrice = round2(basePrice * factor);
        const unitPrice = line.unit_price !== undefined ? line.unit_price : listPrice;

        prepared.push({
          product,
          stock: stock as Stock,
          quantity: line.quantity,
          unitId,
          baseQuantity,
          unitPrice,
          listPrice,
        });
      }

      // 5-6) Narxlar va summalar. `purchase_price` — DAT-02: sotuv paytidagi
      // tannarx shu yerda MUHRLANADI (snapshot) — mahsulot narxi keyin
      // o'zgarsa, bu sotuvning tarixiy COGS'i o'zgarmaydi (`ReportsService`
      // shu ustundan foydalanadi, bugungi `product.purchase_price`dan emas).
      // POS-04 — QQS: mahsulotning sotuv paytidagi `vat_percent`/
      // `price_includes_vat`i MUHRLANADI (`purchase_price` bilan BIR XIL
      // snapshot naqshi) va `computeLineVat` orqali shu qatorning QQS
      // summasi hisoblanadi. "Ichidan" (standart) rejimda `total_price`
      // O'ZGARMAYDI — faqat QQS qismi ajratiladi; "ustidan" rejimda QQS
      // `total_price`ga QO'SHILADI (`common/vat.util.ts`).
      // DE-FIX band 2 — QQS rejimi: ULGURJI mijoz uchun mahsulot sozlamasidan
      // QAT'IY NAZAR "ustidan" (narx + QQS), chakana/usta uchun mahsulot
      // sozlamasi o'zgarishsiz (`resolvePriceIncludesVat` — qaror va sababi
      // `common/vat.util.ts`da izohlangan).
      const itemRows = prepared.map((line) => {
        const baseTotal = round2(line.quantity * line.unitPrice);
        const priceIncludesVat = resolvePriceIncludesVat(customer.price_type, line.product.price_includes_vat);
        const vat = computeLineVat(baseTotal, line.product.vat_percent, priceIncludesVat);
        return {
          product_id: line.product.id,
          quantity: line.quantity,
          unit_id: line.unitId,
          unit_price: line.unitPrice,
          list_price: line.listPrice,
          purchase_price: line.product.purchase_price,
          total_price: vat.totalPrice,
          vat_percent: line.product.vat_percent,
          vat_amount: vat.vatAmount,
        };
      });

      // DE-FIX band 3 — qaysi qatorlarda kassir "standart" narxdan FARQLI
      // narx kiritgani (`PRICE_OVERRIDE` audit yozuvi uchun, pastda).
      const overriddenLines = prepared
        .filter((line) => round2(line.unitPrice) !== round2(line.listPrice))
        .map((line) => ({
          product_id: line.product.id,
          product_name: line.product.name,
          list_price: line.listPrice,
          unit_price: line.unitPrice,
        }));
      const subtotal = round2(itemRows.reduce((sum, row) => sum + row.total_price, 0));
      const discount = Math.max(0, Math.min(dto.discount ?? 0, subtotal));
      const totalAmount = round2(subtotal - discount);
      // NACHALNIK TUZATISHI (ko'rik, POS-04) — QQS chegirmadan OLDIN emas,
      // KEYIN hisoblanadi: chegirma mijoz to'laydigan yakuniy summani
      // kamaytiradi, shuning uchun soliq organiga HAQIQATDA to'langan
      // summaning ichidagi QQS ulushi bildirilishi kerak (o'zbek soliq
      // amaliyoti — chegirma QQS bazasini ham kamaytiradi). Eski kod
      // qatorlar yig'indisini (chegirmasiz) to'g'ridan-to'g'ri `vat_total`
      // sifatida yozardi — chegirma bo'lganda fiskal chekka HAQIQIY
      // to'langan summadan KO'PROQ QQS ko'rsatilardi (soliq hisobotida
      // xato). Endi chegirma NISBATI (`totalAmount / subtotal`) har bir
      // qatorning QQS'iga teng ulushda qo'llanadi — chegirma yo'q bo'lsa
      // (eng ko'p uchraydigan holat) nisbat 1 va natija ESKI bilan BIR
      // XIL (regress yo'q). Qator darajasidagi `order_items.vat_amount`
      // ATAYLAB o'zgartirilmaydi (DAT-02 bilan bir xil — bu qatorning
      // NOMINAL/chegirmasiz QQS snapshoti, chek esa `orders.vat_total`ni
      // ko'rsatadi).
      const rawVatTotal = round2(itemRows.reduce((sum, row) => sum + row.vat_amount, 0));
      const discountRatio = subtotal > 0 ? totalAmount / subtotal : 1;
      const vatTotal = round2(rawVatTotal * discountRatio);

      // 7) Sotuv raqami — DAT-03: `order_number_counters` jadvalidagi ATOMIK
      // UPSERT orqali olinadi. Eski yondashuv (shu yildagi eng katta
      // `order_number`ni `pessimistic_write` bilan izlab topish) bo'sh
      // jadvalga (yangi yil boshida) qulf qo'ya olmasligi sababli poyga
      // holatiga olib kelardi — ikki parallel so'rov bir xil raqamni olib,
      // ikkinchisi `UQ_order_number` bilan qulardi. `INSERT ... ON
      // CONFLICT (year) DO UPDATE ... RETURNING last_seq` Postgres
      // darajasida bitta satr bo'yicha ATOMIK — jadval bo'sh bo'lsa ham
      // (`INSERT` qismi ishga tushadi, `last_seq=1`), parallel so'rovlar esa
      // ketma-ket (hech biri yo'qolmay/takrorlanmay) navbatlanadi.
      // MT-01 (A.3 ziddiyati) — hisoblagich endi `(store_id, year)` bo'yicha
      // MUSTAQIL: ikki do'kon bir xil yilda mustaqil ravishda bir xil
      // "SOT-2026-000001" ishlab chiqarishi mumkin (PK `(store_id, year)`,
      // `26-stores-and-tenancy.sql`).
      const year = new Date().getFullYear();
      const counterRows: { last_seq: number }[] = await manager.query(
        `INSERT INTO order_number_counters (store_id, year, last_seq) VALUES ($1, $2, 1)
         ON CONFLICT (store_id, year) DO UPDATE SET last_seq = order_number_counters.last_seq + 1
         RETURNING last_seq`,
        [storeId, year],
      );
      const orderNumber = formatOrderNumber(year, counterRows[0]!.last_seq);

      // 9) Dastlabki to'lov — total_amount dan oshmaydi
      const paidAmount = dto.payment ? Math.max(0, Math.min(round2(dto.payment.amount), totalAmount)) : 0;
      const creditAmount = round2(totalAmount - paidAmount);

      // RET-03 — qarz limiti va muddati o'tgan nasiya tekshiruvi. FAQAT
      // yangi sotuv QARZ hosil qilganda (creditAmount > 0) tekshiriladi —
      // to'liq naqd/karta sotuv hech qanday yangi kredit riskini
      // oshirmaydi, shuning uchun bloklanmaydi.
      // DE-FIX band 4 — bir martalik qarz limiti override'i (`dto.allow_over_limit`,
      // faqat ADMIN/MENEJER). Mijozning `debt_limit`i O'ZGARMAYDI — shu
      // o'zgaruvchi FAQAT audit yozuvi uchun (pastda, order.id ma'lum
      // bo'lgandan keyin) ishlatiladi.
      let debtLimitOverride: { limit: number; debtBefore: number; newDebt: number } | null = null;

      if (creditAmount > 0) {
        // a) Kredit limiti. `debt_limit <= 0` — limitsiz (tekshiruv yo'q,
        // ba'zi mijozga chegarasiz ishonch, regress yo'q).
        if (customer.debt_limit > 0) {
          const newDebt = round2(customer.debt + creditAmount);
          if (newDebt > customer.debt_limit) {
            const canOverride =
              dto.allow_over_limit === true &&
              (currentUser.role === UserRole.ADMIN || currentUser.role === UserRole.MENEJER);
            if (!canOverride) {
              throw new ConflictException(
                `Mijozning qarz limiti oshib ketadi: limit ${customer.debt_limit}, yangi qarz ${newDebt}`,
              );
            }
            debtLimitOverride = { limit: customer.debt_limit, debtBefore: customer.debt, newDebt };
          }
        }

        // b) Muddati o'tgan TO'LIQ nasiya (paid_amount=0) sotuv bor mijozga
        // yangi nasiya bloklanadi — qisman to'lovli muddati o'tgan sotuvga
        // ruxsat beriladi (ACCEPTANCE.md RET-03 "chekka holatlar").
        const overdueFullCredit = await manager
          .getRepository(Order)
          .createQueryBuilder('o')
          .where('o.customer_id = :customerId', { customerId: customer.id })
          .andWhere('o.status != :cancelled', { cancelled: OrderStatus.BEKOR_QILINGAN })
          .andWhere('o.paid_amount = 0')
          .andWhere('o.due_date IS NOT NULL')
          .andWhere('o.due_date < :now', { now: new Date() })
          .getExists();
        if (overdueFullCredit) {
          throw new ConflictException(
            "Mijozning muddati o'tgan, to'liq nasiya sotuvi bor — yangi nasiya savdosi bloklangan",
          );
        }
      }

      const paymentStatus = computePaymentStatus(totalAmount, paidAmount);
      // RET-03 — due_date FAQAT to'liq to'lanmagan sotuvda hisoblanadi
      // (`computeDueDate`); to'liq to'langanda qarz yo'q, muddat ma'nosiz.
      const dueDate = computeDueDate(new Date(), customer.default_payment_days, paymentStatus);

      // ADR-14 — bound to the register of the seller's own open shift here.
      const cashRegisterId = await resolveSaleCashRegisterId(manager, {
        storeId, warehouseId: warehouse.id, userId: currentUser.id,
      });

      const order = await manager.save(
        manager.create(Order, {
          store_id: storeId,
          cash_register_id: cashRegisterId,
          order_number: orderNumber,
          customer_id: customer.id,
          warehouse_id: warehouse.id,
          user_id: currentUser.id,
          status: OrderStatus.YANGI,
          payment_status: paymentStatus,
          subtotal,
          discount,
          total_amount: totalAmount,
          paid_amount: paidAmount,
          due_date: dueDate,
          note: dto.note ?? null,
          vat_total: vatTotal,
        }),
      );

      await manager.save(
        OrderItem,
        itemRows.map((row) => manager.create(OrderItem, { ...row, order_id: order.id })),
      );

      // DE-FIX band 3 — kassir qo'lda narx o'zgartirgan bo'lsa, qaysi
      // mahsulot(lar), standart narx va kiritilgan narx BITTA audit
      // yozuvida (bir nechta qator o'zgargan bo'lsa ham) — bitta sotuvdagi
      // barcha o'zgarishlarni bitta joydan o'qish osonroq, audit jurnali
      // ro'yxatida har bir qator uchun alohida yozuv bo'lsa sotuv bo'yicha
      // filtrlashda keraksiz shovqin ko'payardi (`DELIVERY_ASSIGNED` kabi
      // boshqa bitta-amal-bitta-yozuv holatlaridan FARQLI — bu yerda "bitta
      // amal" aslida bitta sotuv, ko'p qatorli bo'lishi mumkin).
      if (overriddenLines.length > 0) {
        await this.auditLogs.record({
          user_id: currentUser.id,
          user_role: currentUser.role,
          action: 'PRICE_OVERRIDE',
          entity: 'orders',
          entity_id: String(order.id),
          method: 'POST',
          path: '/orders',
          status_code: 201,
          ip_address: null,
          user_agent: null,
          summary: `${overriddenLines.length} qatorda narx qo'lda o'zgartirildi (${orderNumber})`,
          old_value: { items: overriddenLines.map((l) => ({ product_id: l.product_id, list_price: l.list_price })) },
          new_value: { items: overriddenLines.map((l) => ({ product_id: l.product_id, unit_price: l.unit_price })) },
        });
      }

      // DE-FIX band 4 — qarz limiti override ishlatilgan bo'lsa: kim
      // ruxsat berdi (`currentUser`), mijoz, limit qancha, qarz qancha
      // bo'lgani.
      if (debtLimitOverride) {
        await this.auditLogs.record({
          user_id: currentUser.id,
          user_role: currentUser.role,
          action: 'DEBT_LIMIT_OVERRIDE',
          entity: 'orders',
          entity_id: String(order.id),
          method: 'POST',
          path: '/orders',
          status_code: 201,
          ip_address: null,
          user_agent: null,
          summary: `Qarz limiti ${debtLimitOverride.limit} dan oshirilgan sotuvga ruxsat berildi (${orderNumber})`,
          old_value: {
            customer_id: customer.id,
            debt_limit: debtLimitOverride.limit,
            debt_before: debtLimitOverride.debtBefore,
          },
          new_value: { debt_after: debtLimitOverride.newDebt },
        });
      }

      // 8) Qoldiqni kamaytirish + CHIQIM harakati. RET-01 — ayiriladigan/
      // harakat jurnaliga yoziladigan miqdor DOIM `baseQuantity` (bazaviy
      // birlikda) — `stock.quantity` va `stock_movements.quantity` har doim
      // bazaviy birlikda saqlanadi, kassir tanlagan birlik (`line.quantity`,
      // `line.unitId`) faqat `order_items`da tarix uchun saqlanadi.
      for (const line of prepared) {
        line.stock.quantity = round3(line.stock.quantity - line.baseQuantity);
        await manager.save(Stock, line.stock);

        await manager.save(
          StockMovement,
          manager.create(StockMovement, {
            store_id: storeId,
            product_id: line.product.id,
            warehouse_id: warehouse.id,
            type: MovementType.CHIQIM,
            quantity: line.baseQuantity,
            unit_price: line.unitPrice,
            reference_type: MovementReference.ORDER,
            reference_id: order.id,
            note: orderNumber,
            user_id: currentUser.id,
          }),
        );
      }

      if (dto.payment && paidAmount > 0) {
        await manager.save(
          Payment,
          manager.create(Payment, {
            order_id: order.id,
            amount: paidAmount,
            method: dto.payment.method,
            user_id: currentUser.id,
            note: null,
            type: PaymentType.TOLOV,
          }),
        );
      }

      // 11) Mijoz qarzini qayta hisoblash
      await this.recalcCustomerDebt(manager, customer.id);

      return this.loadDetail(manager, order.id, currentUser);
    });

    // POS-05 — fiskallashtirish TRANZAKSIYADAN TASHQARIDA, fire-and-forget:
    // operator sekin/ishlamay qolsa ham sotuvning o'zi allaqachon yakunlangan
    // (`OFF`/`WARN` rejimda davom etadi — `BLOCK` esa yuqorida OLDINDAN
    // to'xtatilgan bo'lardi). Xato yutiladi — `FiscalService` o'z ichida
    // audit yozadi va `orders.fiscal_status`ni yangilaydi, bu yerda sotuv
    // natijasiga ta'sir qilmasligi kerak.
    void this.fiscalService?.handleNewOrder(detail.id, currentUser).catch(() => {});

    return detail;
  }

  /** `PATCH /orders/:id/status` — bekor qilinganda qoldiq ortga qaytariladi (brief 5-bo'lim, 3-qoida) */
  async updateStatus(id: number, dto: UpdateOrderStatusDto, currentUser: AuthUser): Promise<OrderDetail> {
    const detail = await this.dataSource.transaction(async (manager) => {
      // NACHALNIK KO'RIGI — RET-08 IDEMPOTENTLIK: bitta sotuvni bekor
      // qilish so'rovi ikki (yoki undan ko'p) marta parallel kelsa
      // (masalan ikki marosimda tugma ikki marta bosilsa, yoki tarmoq
      // qayta urinishi), qulflashsiz HAR BIRI `order.status !== BEKOR_QILINGAN`
      // tekshiruvidan muvaffaqiyatli o'tib, qoldiqni QAYTA-QAYTA omborga
      // qaytarardi va HAR BIRI alohida `QAYTARISH` pul qaytarish yozuvi
      // yaratardi. Haqiqiy sinov (tuzatishdan OLDIN): 5 parallel bekor
      // qilish — HAMMASI 200 bilan o'tgan, qoldiq 99 (sotuvdan keyin) dan
      // 104ga chiqgan (5 marta +1 qaytgan) va 5 ta QAYTARISH yozuvi
      // yaratilgan (kassadan 5 marta pul "qaytarilgan"). Tuzatish — `Stock`/
      // `Customer` qatori qanday qulflanishi bilan BIR XIL naqsh: `order`
      // qatori `pessimistic_write` bilan qulflanadi, ikkinchi parallel
      // so'rov birinchisi COMMIT bo'lgunicha kutadi va keyin ALLAQACHON
      // `BEKOR_QILINGAN` holatni ko'rib, `ConflictException` bilan rad
      // etiladi.
      const order = await manager
        .getRepository(Order)
        .createQueryBuilder('o')
        .setLock('pessimistic_write')
        .where('o.id = :id', { id })
        .andWhere('o.store_id = :storeId', { storeId: currentUser.storeId })
        .getOne();
      if (!order) throw new NotFoundException('Sotuv topilmadi');

      if (order.status === OrderStatus.BEKOR_QILINGAN) {
        throw new ConflictException("Bekor qilingan sotuvning holatini o'zgartirib bo'lmaydi");
      }

      if (dto.status === OrderStatus.BEKOR_QILINGAN) {
        // RET-01 — `product` relatsiyasi kerak (`base_unit_id`), chunki
        // qaytariladigan miqdor bazaviy birlikda bo'lishi kerak, lekin
        // `item.quantity` sotuv paytida TANLANGAN birlikda saqlangan
        // (masalan "4 qop") — qoldiqni to'g'ri ortga qaytarish uchun
        // qayta `factor_to_base`ga ko'paytiriladi.
        const items = await manager.find(OrderItem, {
          where: { order_id: order.id },
          relations: { product: true },
        });

        for (const item of items) {
          const { factor } = await this.resolveUnitFactor(manager, item.product, item.unit_id);
          const baseQuantity = convertToBase(item.quantity, factor);

          const stock = await manager
            .getRepository(Stock)
            .createQueryBuilder('s')
            .setLock('pessimistic_write')
            .where('s.product_id = :productId', { productId: item.product_id })
            .andWhere('s.warehouse_id = :warehouseId', { warehouseId: order.warehouse_id })
            .getOne();

          if (stock) {
            stock.quantity = round3(stock.quantity + baseQuantity);
            await manager.save(Stock, stock);
          } else {
            await manager.save(
              Stock,
              manager.create(Stock, {
                store_id: order.store_id,
                product_id: item.product_id,
                warehouse_id: order.warehouse_id,
                quantity: baseQuantity,
              }),
            );
          }

          // Bekor qilinganda mahsulot JISMONAN omborga qaytadi, shuning uchun
          // bu KIRIM harakati. Dastlab bu yerda KORREKSIYA yozilardi va
          // qoldiq invarianti buzilardi: `quantity` ustuni ishorasiz
          // (CHECK > 0), demak harakat turi yo'nalishni aniqlaydi —
          // KIRIM qo'shadi, CHIQIM va KORREKSIYA ayiradi. KORREKSIYA esa
          // faqat kamaytirish uchun (inventarizatsiya farqi, yaroqsizlik).
          await manager.save(
            StockMovement,
            manager.create(StockMovement, {
              store_id: order.store_id,
              product_id: item.product_id,
              warehouse_id: order.warehouse_id,
              type: MovementType.KIRIM,
              quantity: baseQuantity,
              unit_price: item.unit_price,
              reference_type: MovementReference.ORDER,
              reference_id: order.id,
              note: `${order.order_number} bekor qilindi`,
              user_id: currentUser.id,
            }),
          );
        }

        // RET-08 — naqd/karta/o'tkazma to'langan sotuv bekor qilinganda
        // kassadan pul QAYTARILISHI kerak, aks holda kassa balansi
        // tizimdagidan farq beradi. `paid_amount=0` bo'lsa yozuv
        // YARATILMAYDI (ACCEPTANCE.md RET-08 "chekka holatlar"). Qaytarish
        // usuli oxirgi TO'LOV yozuvining usulini meros oladi — bitta sotuvga
        // bir nechta usul bilan to'lov qilingan bo'lsa ham, umumiy
        // `paid_amount` BITTA `QAYTARISH` yozuvi bilan yopiladi (buxgalteriya
        // uchun "qancha pul qaytarildi" savoli bitta aniq yozuv bilan javob
        // topadi — usul yagona bo'lishi shart emas, faqat ma'lumot uchun).
        if (order.paid_amount > 0) {
          const lastPayment = await manager.getRepository(Payment).findOne({
            where: { order_id: order.id, type: PaymentType.TOLOV },
            order: { paid_at: 'DESC' },
          });

          await manager.save(
            Payment,
            manager.create(Payment, {
              order_id: order.id,
              amount: order.paid_amount,
              method: lastPayment?.method ?? PaymentMethod.NAQD,
              user_id: currentUser.id,
              note: `${order.order_number} bekor qilingani uchun qaytarish`,
              type: PaymentType.QAYTARISH,
            }),
          );

          order.paid_amount = 0;
          order.payment_status = computePaymentStatus(order.total_amount, 0);
        }
      }

      order.status = dto.status;
      await manager.save(order);

      await this.recalcCustomerDebt(manager, order.customer_id);

      return this.loadDetail(manager, order.id, currentUser);
    });

    // ADR-14 — after the cancel commits, fire-and-forget like the sale: a
    // refund receipt is issued only if the sale was fiscalized successfully
    // (`FiscalService.handleCancelledOrder`).
    if (dto.status === OrderStatus.BEKOR_QILINGAN) {
      void this.fiscalService?.handleCancelledOrder(detail.id, currentUser).catch(() => {});
    }
    return detail;
  }

  /** `POST /orders/:id/payments` */
  async addPayment(id: number, dto: AddPaymentDto, currentUser: AuthUser): Promise<OrderDetail> {
    if (dto.amount <= 0) {
      throw new BadRequestException("To'lov summasi noldan katta bo'lishi kerak");
    }

    return this.dataSource.transaction(async (manager) => {
      // NACHALNIK KO'RIGI — xuddi `updateStatus`dagi kabi POYGA HOLATI:
      // ikki parallel `addPayment` bir xil sotuvga bir vaqtda to'lov
      // qo'shsa, ikkisi ham ESKI `paid_amount`ni o'qib, ikkisi ham
      // "qoldiqdan ko'p emas" tekshiruvidan o'tishi mumkin edi — natijada
      // `paid_amount` `total_amount`dan oshib ketardi (mijoz haqiqatan
      // to'lagan summadan ko'p "to'langan" deb hisoblanardi). `order`
      // qatori `pessimistic_write` bilan qulflanadi — ikkinchi parallel
      // so'rov birinchisi COMMIT bo'lgunicha kutadi va ALLAQACHON
      // yangilangan `paid_amount`ni ko'radi.
      const order = await manager
        .getRepository(Order)
        .createQueryBuilder('o')
        .setLock('pessimistic_write')
        .where('o.id = :id', { id })
        .andWhere('o.store_id = :storeId', { storeId: currentUser.storeId })
        .getOne();
      if (!order) throw new NotFoundException('Sotuv topilmadi');

      if (order.status === OrderStatus.BEKOR_QILINGAN) {
        throw new ConflictException("Bekor qilingan sotuvga to'lov qo'shib bo'lmaydi");
      }

      const remaining = round2(order.total_amount - order.paid_amount);
      if (dto.amount > remaining) {
        throw new ConflictException(`To'lov qoldiqdan ko'p: qolgan summa ${remaining}`);
      }

      await manager.save(
        Payment,
        manager.create(Payment, {
          order_id: order.id,
          amount: dto.amount,
          method: dto.method,
          user_id: currentUser.id,
          note: dto.note ?? null,
          type: PaymentType.TOLOV,
        }),
      );

      order.paid_amount = round2(order.paid_amount + dto.amount);
      order.payment_status = computePaymentStatus(order.total_amount, order.paid_amount);
      await manager.save(order);

      await this.recalcCustomerDebt(manager, order.customer_id);

      return this.loadDetail(manager, order.id, currentUser);
    });
  }

  /**
   * `PATCH /orders/:id/delivery` — D3: buyurtmani yetkazishga tayinlash
   * (ACCEPTANCE.md, D-bo'lim izohi). Faqat `OMBORCHI` yoki `ADMIN`/`MENEJER`
   * rolidagi xodim tayinlanishi mumkin (haydovchi sifatida ADMIN/MENEJER
   * ham borishi mumkin bo'lgan kichik do'konlar uchun — SOTUVCHI esa yo'q).
   *
   * `order` qatori boshqa yozish amallari (`create`/`updateStatus`/
   * `addPayment`) bilan BIR XIL naqsh bo'yicha `pessimistic_write` bilan
   * qulflanadi — ikki parallel tayinlash so'rovi ketma-ket ishlaydi.
   */
  async assignDelivery(id: number, dto: AssignDeliveryDto, currentUser: AuthUser): Promise<OrderDetail> {
    return this.dataSource.transaction(async (manager) => {
      const order = await manager
        .getRepository(Order)
        .createQueryBuilder('o')
        .setLock('pessimistic_write')
        .where('o.id = :id', { id })
        .andWhere('o.store_id = :storeId', { storeId: currentUser.storeId })
        .getOne();
      if (!order) throw new NotFoundException('Sotuv topilmadi');

      if (order.status === OrderStatus.BEKOR_QILINGAN) {
        throw new ConflictException("Bekor qilingan sotuvga yetkazuvchi tayinlab bo'lmaydi");
      }

      const deliveryUser = await manager.findOne(User, { where: { id: dto.delivery_user_id } });
      if (!deliveryUser) throw new NotFoundException('Yetkazuvchi xodim topilmadi');
      if (![UserRole.OMBORCHI, UserRole.ADMIN, UserRole.MENEJER].includes(deliveryUser.role)) {
        throw new BadRequestException(
          "Yetkazuvchi faqat OMBORCHI, ADMIN yoki MENEJER rolidagi xodim bo'lishi mumkin",
        );
      }
      // MT-04 (ACCEPTANCE-2.md) — yetkazuvchi xodim AYNAN shu do'konga
      // biriktirilganligi tekshiriladi (boshqa do'kon xodimiga yetkazishni
      // "topshirib" bo'lmaydi).
      const deliveryUserBelongs = await manager.getRepository(UserStore).exists({
        where: { user_id: deliveryUser.id, store_id: currentUser.storeId ?? -1 },
      });
      if (!deliveryUserBelongs) {
        throw new BadRequestException("Bu foydalanuvchi ushbu do'konga biriktirilmagan");
      }
      // UX-2-FIX (🔵 6-band, HOLAT.md D3) — `deliveryCandidates()` (pastda)
      // nofaol xodimlarni ro'yxatdan OLDINDAN filtrlaydi, lekin to'g'ridan-to'g'ri
      // `PATCH /orders/:id/delivery` so'rovida bu tekshiruv YO'Q edi — frontend
      // dropdown xavfsiz bo'lsa ham, API orqali bloklangan xodimga baribir
      // tayinlash mumkin edi.
      if (!deliveryUser.is_active) {
        throw new BadRequestException("Yetkazuvchi xodim bloklangan (nofaol) — unga yetkazish tayinlab bo'lmaydi");
      }

      const previousUserId = order.delivery_user_id;
      order.delivery_user_id = deliveryUser.id;
      order.delivery_status = DeliveryStatus.TAYINLANDI;
      order.delivery_assigned_at = new Date();
      // Qayta tayinlashda (masalan bitta yetkazuvchi kasal bo'lib qolsa)
      // yangi sikl boshlanadi — oldingi yakunlanish vaqti o'chiriladi.
      order.delivery_completed_at = null;
      await manager.save(order);

      // SYS-02 — kim kimga tayinlagani audit jurnalida qolishi SHART.
      await this.auditLogs.record({
        user_id: currentUser.id,
        user_role: currentUser.role,
        action: 'DELIVERY_ASSIGNED',
        entity: 'orders',
        entity_id: String(id),
        method: 'PATCH',
        path: `/orders/${id}/delivery`,
        status_code: 200,
        ip_address: null,
        user_agent: null,
        summary: null,
        old_value: previousUserId !== null ? { delivery_user_id: previousUserId } : null,
        new_value: { delivery_user_id: deliveryUser.id },
      });

      return this.loadDetail(manager, order.id, currentUser);
    });
  }

  /**
   * `PATCH /orders/:id/delivery/complete` — D3: the assignee marks the delivery
   * as done. Everyone except `ADMIN`/`MENEJER` may complete only the order
   * assigned to them (otherwise 403); those two may complete any order, for
   * example to correct one the assignee could not mark.
   */
  async completeDelivery(id: number, currentUser: AuthUser): Promise<OrderDetail> {
    return this.dataSource.transaction(async (manager) => {
      const order = await manager
        .getRepository(Order)
        .createQueryBuilder('o')
        .setLock('pessimistic_write')
        .where('o.id = :id', { id })
        .andWhere('o.store_id = :storeId', { storeId: currentUser.storeId })
        .getOne();
      if (!order) throw new NotFoundException('Sotuv topilmadi');

      if (order.delivery_user_id === null) {
        throw new ConflictException('Bu sotuvga hali yetkazuvchi tayinlanmagan');
      }

      // Allow-list: `orders.delivery.complete` can be granted to any role, so
      // everyone except ADMIN/MENEJER is limited to their own delivery. The assignment itself is
      // the access grant (ADR-12): an assigned keeper may deliver an order of any warehouse.
      const mayCompleteAny = currentUser.role === UserRole.ADMIN || currentUser.role === UserRole.MENEJER;
      if (!mayCompleteAny && order.delivery_user_id !== currentUser.id) {
        throw new ForbiddenException(
          'Bu sotuv sizga tayinlanmagan — faqat tayinlangan yetkazuvchi yakunlay oladi',
        );
      }

      if (order.delivery_status === DeliveryStatus.YETKAZILDI) {
        throw new ConflictException('Bu sotuv allaqachon yetkazilgan deb belgilangan');
      }

      const previousStatus = order.delivery_status;
      order.delivery_status = DeliveryStatus.YETKAZILDI;
      order.delivery_completed_at = new Date();
      await manager.save(order);

      await this.auditLogs.record({
        user_id: currentUser.id,
        user_role: currentUser.role,
        action: 'DELIVERY_COMPLETED',
        entity: 'orders',
        entity_id: String(id),
        method: 'PATCH',
        path: `/orders/${id}/delivery/complete`,
        status_code: 200,
        ip_address: null,
        user_agent: null,
        summary: null,
        old_value: { delivery_status: previousStatus },
        new_value: { delivery_status: DeliveryStatus.YETKAZILDI },
      });

      return this.loadDetail(manager, order.id, currentUser);
    });
  }

  /**
   * `GET /orders/delivery-candidates` — D3: yetkazuvchi tanlash
   * dropdown'i uchun nomzodlar ro'yxati (`ADMIN`/`MENEJER`). `GET /users`
   * ADMIN-only bo'lgani uchun (ACCEPTANCE.md ruxsat matritsasi) MENEJER
   * uchun alohida, PII'siz (faqat `id`/`full_name`/`role`), tor qamrovli
   * endpoint — `users.controller.ts` ruxsat qoidasi O'ZGARTIRILMAYDI.
   */
  async deliveryCandidates(currentUser: AuthUser): Promise<(UserBrief & { role: UserRole })[]> {
    // MT-02/MT-03 — faqat shu DO'KONGA biriktirilgan xodimlar (`users`da
    // to'g'ridan-to'g'ri `store_id` yo'q — A.1 band 1, `user_stores` orqali).
    const rows = await this.users
      .createQueryBuilder('u')
      .innerJoin('user_stores', 'us', 'us.user_id = u.id AND us.store_id = :storeId', {
        storeId: currentUser.storeId,
      })
      .where('u.role IN (:...roles)', { roles: [UserRole.OMBORCHI, UserRole.ADMIN, UserRole.MENEJER] })
      .orderBy('u.full_name', 'ASC')
      .getMany();
    return rows.filter((u) => u.is_active).map((u) => ({ id: u.id, full_name: u.full_name, role: u.role }));
  }

  /** Mijozning `debt`ini `Σ(total_amount − paid_amount)` sifatida qayta hisoblaydi (bekor qilinganlarsiz). */
  private async recalcCustomerDebt(manager: EntityManager, customerId: number): Promise<void> {
    const result = await manager
      .getRepository(Order)
      .createQueryBuilder('o')
      .select('COALESCE(SUM(o.total_amount - o.paid_amount), 0)', 'debt')
      .where('o.customer_id = :customerId', { customerId })
      .andWhere('o.status != :cancelled', { cancelled: OrderStatus.BEKOR_QILINGAN })
      .getRawOne<{ debt: string }>();

    await manager.update(Customer, customerId, { debt: round2(Number(result?.debt ?? 0)) });
  }

  private async loadDetail(manager: EntityManager, id: number, currentUser: AuthUser): Promise<OrderDetail> {
    const order = await manager.findOne(Order, {
      // MT-03 — boshqa do'kon sotuvini `id` orqali "taxmin qilib" so'rash → 404.
      where: { id, store_id: currentUser.storeId ?? -1 },
      relations: {
        customer: true,
        warehouse: true,
        user: true,
        delivery_user: true,
        cash_register: true,
        items: { product: { unit: true }, unit: true },
        payments: { user: true },
      },
    });
    if (!order) throw new NotFoundException('Sotuv topilmadi');
    return this.toDetail(order, currentUser);
  }

  private toDetail(order: Order, currentUser: AuthUser): OrderDetail {
    const withMoney = canSeeMoney(currentUser.role);
    const detail: OrderDetail = {
      ...(withMoney ? pickOrder(order) : stripOrderMoney(pickOrder(order))),
      customer: order.customer ? this.pickCustomerDetail(order.customer, order, currentUser) : undefined,
      warehouse: order.warehouse ? this.pickWarehouse(order.warehouse) : undefined,
      user: order.user ? this.pickUser(order.user) : undefined,
      delivery_user: order.delivery_user ? this.pickUser(order.delivery_user) : undefined,
      items: order.items?.map((item) => ({
        id: item.id,
        order_id: item.order_id,
        product_id: item.product_id,
        quantity: item.quantity,
        unit_id: item.unit_id,
        unit: item.unit,
        unit_price: item.unit_price,
        list_price: item.list_price,
        total_price: item.total_price,
        vat_percent: item.vat_percent,
        vat_amount: item.vat_amount,
        product: item.product
          ? {
              id: item.product.id,
              name: item.product.name,
              sku: item.product.sku,
              // DE-FIX band 1 (POS-02) — chek qatorida kichik shriftda
              // ko'rsatiladi (`ReceiptPrint.tsx`), to'ldirilmagan bo'lsa
              // frontend umuman ko'rsatmaydi.
              mxik_code: item.product.mxik_code,
              barcode: item.product.barcode,
              unit: item.product.unit,
            }
          : undefined,
      })),
      payments: order.payments?.map((payment) => ({
        id: payment.id,
        order_id: payment.order_id,
        amount: payment.amount,
        method: payment.method,
        type: payment.type,
        user_id: payment.user_id,
        paid_at: payment.paid_at,
        note: payment.note,
        user: payment.user ? this.pickUser(payment.user) : undefined,
      })),
    };
    if (!withMoney) {
      delete detail.payments;
      for (const item of detail.items ?? []) {
        delete item.unit_price;
        delete item.list_price;
        delete item.total_price;
        delete item.vat_amount;
      }
    }
    return detail;
  }

  private async itemCountsFor(orderIds: number[]): Promise<Map<number, number>> {
    if (orderIds.length === 0) return new Map();
    const rows = await this.orderItems
      .createQueryBuilder('oi')
      .select('oi.order_id', 'order_id')
      .addSelect('COUNT(oi.id)', 'count')
      .where('oi.order_id IN (:...ids)', { ids: orderIds })
      .groupBy('oi.order_id')
      .getRawMany<{ order_id: number; count: string }>();
    return new Map(rows.map((row) => [Number(row.order_id), Number(row.count)]));
  }

  private applyFilters(qb: SelectQueryBuilder<Order>, query: OrderQueryDto, withMoney: boolean): void {
    if (query.status) qb.andWhere('o.status = :status', { status: query.status });
    // ADR-12 — filtering by payment status would reveal it to a role that must not see it.
    if (query.paymentStatus && withMoney) qb.andWhere('o.payment_status = :paymentStatus', { paymentStatus: query.paymentStatus });
    if (query.warehouseId) qb.andWhere('o.warehouse_id = :warehouseId', { warehouseId: query.warehouseId });
    if (query.userId) qb.andWhere('o.user_id = :userId', { userId: query.userId });
    if (query.customerId) qb.andWhere('o.customer_id = :customerId', { customerId: query.customerId });
    if (query.from) qb.andWhere('o.created_at >= :from', { from: query.from });
    if (query.to) qb.andWhere('o.created_at <= :to', { to: `${query.to} 23:59:59.999` });
    if (query.search) {
      qb.andWhere('(o.order_number ILIKE :search OR customer.full_name ILIKE :search)', {
        search: `%${query.search}%`,
      });
    }
  }

  /**
   * PII niqoblash qoidalari (ACCEPTANCE.md, B-bo'lim) — OMBORCHI mijozning
   * telefonini sotuv ichida ham ko'rmasligi kerak (`CustomersService` bilan
   * BIR XIL qoida — `canSeeCustomerContact`). RO'YXATDA (`findAll`) FAQAT
   * shu funksiya ishlatiladi — kontekstli yetkazish istisnosi YO'Q.
   */
  private pickCustomer(customer: Customer, role: UserRole, permissions: readonly string[] | undefined): CustomerBrief {
    const brief: CustomerBrief = {
      id: customer.id, full_name: customer.full_name, type: customer.type, phone: customer.phone,
    };
    if (!canSeeCustomerContact(role) || !holdsCustomersRead(permissions)) delete brief.phone;
    return brief;
  }

  /**
   * D3 — bitta buyurtma tafsilotida (`GET /orders/:id` va yetkazish
   * endpointlari) ishlatiladigan kengaytirilgan nusxa: `address` ham
   * qo'shiladi, va OMBORCHI uchun KONTEKSTLI PII istisnosi qo'llanadi
   * (`canSeeCustomerContactForDelivery`) — FAQAT shu buyurtma
   * (`order.delivery_user_id === currentUser.id`) VA yetkazish hali
   * yakunlanmagan (`delivery_status !== YETKAZILDI`) bo'lsa.
   *
   * Umumiy qoida (`canSeeCustomerContact`) bo'shashtirilmaydi — bu funksiya
   * `pickCustomer`dan ALOHIDA, faqat shu kontekstda chaqiriladi.
   *
   * For other roles a revoked `customers.read` still hides the contact; OMBORCHI
   * (which has no `customers.read` by design) keeps the exception for its own delivery.
   */
  private pickCustomerDetail(customer: Customer, order: Order, currentUser: AuthUser): CustomerDetailBrief {
    const brief: CustomerDetailBrief = {
      id: customer.id,
      full_name: customer.full_name,
      type: customer.type,
      phone: customer.phone,
      address: customer.address,
    };
    const isAssignedUnfinishedDelivery =
      order.delivery_user_id === currentUser.id && order.delivery_status !== DeliveryStatus.YETKAZILDI;
    // OMBORCHI no longer holds `customers.read` (ADR-12), so the delivery exception must not
    // depend on it: it applies to this one order only (the order is already warehouse-scoped).
    const deliveryException = isAssignedUnfinishedDelivery && !canSeeCustomerContact(currentUser.role);
    if (
      !deliveryException
      && (
        !holdsCustomersRead(currentUser.permissions)
        || !canSeeCustomerContactForDelivery(currentUser.role, isAssignedUnfinishedDelivery)
      )
    ) {
      delete brief.phone;
      delete brief.address;
    }
    return brief;
  }

  private pickWarehouse(warehouse: Warehouse): WarehouseBrief {
    return { id: warehouse.id, name: warehouse.name };
  }

  private pickUser(user: User): UserBrief {
    return { id: user.id, full_name: user.full_name };
  }

  /**
   * RET-01 — kassir TANLAGAN birlikni (`requestedUnitId`, berilmasa
   * `product.base_unit_id`) bazaviy birlikka nisbatan koeffitsientga
   * aylantiradi.
   *
   * Bazaviy birlikning o'zi tanlangan bo'lsa (yoki umuman tanlanmagan bo'lsa
   * — orqaga moslik) `factor = 1`, qo'shimcha SQL so'rovsiz. Boshqa birlik
   * so'ralgan bo'lsa `unit_conversions`dan qidiriladi; topilmasa — bu
   * mahsulot uchun bunday sotuv birligi ULUMAN YO'Q, aniq 400 xato.
   */
  private async resolveUnitFactor(
    manager: EntityManager,
    product: Product,
    requestedUnitId: number | undefined,
  ): Promise<{ unitId: number; factor: number }> {
    const unitId = requestedUnitId ?? product.base_unit_id;
    if (unitId === product.base_unit_id) {
      return { unitId, factor: 1 };
    }

    const conversion = await manager.findOne(UnitConversion, {
      where: { product_id: product.id, unit_id: unitId },
    });
    if (!conversion) {
      throw new BadRequestException(
        `"${product.name}" uchun bu o'lchov birligi mavjud emas (ID ${unitId})`,
      );
    }
    return { unitId, factor: conversion.factor_to_base };
  }

  /**
   * RET-02 — mijoz `price_type`iga mos narxni qaytaradi. `unit_conversions`
   * singari, bazaviy birlik narxi: `product_prices` dan topilmasa
   * `product.sale_price`ga fallback qilinadi (`resolveTierPrice`, xato
   * bermaydi).
   */
  private async resolveBasePrice(
    manager: EntityManager,
    product: Product,
    priceType: PriceType,
  ): Promise<number> {
    const rows = await manager.find(ProductPrice, { where: { product_id: product.id } });
    const tierPrices: Partial<Record<PriceType, number>> = {};
    for (const row of rows) tierPrices[row.price_type] = row.price;
    return resolveTierPrice(priceType, product.sale_price, tierPrices);
  }
}
