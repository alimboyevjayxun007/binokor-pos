import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository, SelectQueryBuilder } from 'typeorm';
import {
  Customer, MovementReference, MovementType, Order, OrderItem, OrderStatus, Payment, Product,
  Stock, StockMovement, Unit, User, Warehouse,
} from '../../database/entities/index.js';
import { paginated, type AuthUser, type ListMeta } from '../../common/index.js';
import type {
  AddPaymentDto, CreateOrderDto, CreateOrderItemDto, OrderQueryDto, UpdateOrderStatusDto,
} from './dto/order.dto.js';
import { generateOrderNumber } from './order-number.util.js';
import { computePaymentStatus } from './payment-status.util.js';

/* ===== Javobda ko'rsatiladigan qisqartirilgan bog'lanishlar ===== */

type CustomerBrief = Pick<Customer, 'id' | 'full_name' | 'type' | 'phone'>;
type WarehouseBrief = Pick<Warehouse, 'id' | 'name'>;
type UserBrief = Pick<User, 'id' | 'full_name'>;
type ProductBrief = Pick<Product, 'id' | 'name' | 'sku'> & { unit?: Unit };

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
  payment_status: Order['payment_status'];
  subtotal: number;
  discount: number;
  total_amount: number;
  paid_amount: number;
  note: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface OrderListItem extends OrderBase {
  customer?: CustomerBrief;
  warehouse?: WarehouseBrief;
  user?: UserBrief;
  item_count: number;
}

export interface OrderItemDetail {
  id: number;
  order_id: number;
  product_id: number;
  quantity: number;
  unit_price: number;
  total_price: number;
  product?: ProductBrief;
}

export interface PaymentDetail {
  id: number;
  order_id: number;
  amount: number;
  method: Payment['method'];
  user_id: number;
  paid_at: Date;
  note: string | null;
  user?: UserBrief;
}

export interface OrderDetail extends OrderBase {
  customer?: CustomerBrief;
  warehouse?: WarehouseBrief;
  user?: UserBrief;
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
    created_at: order.created_at,
    updated_at: order.updated_at,
  };
}

interface PreparedLine {
  product: Product;
  stock: Stock;
  quantity: number;
  unitPrice: number;
}

/** `product_id` bo'yicha birlashtirilgan savat qatori (brief 5-bo'lim, 3-qoida) */
interface MergedLine {
  product_id: number;
  quantity: number;
  unit_price?: number;
}

/** Pulni 2, miqdorni 3 kasr xonaga yaxlitlaydi — IEEE-754 suzuvchi nuqta xatolarining oldini oladi. */
const round2 = (value: number): number => Math.round(value * 100) / 100;
const round3 = (value: number): number => Math.round(value * 1000) / 1000;

/** Bir xil `product_id` bilan kelgan qatorlarni birlashtiradi (miqdorlar qo'shiladi). */
function mergeOrderItems(items: CreateOrderItemDto[]): MergedLine[] {
  const merged = new Map<number, MergedLine>();
  for (const item of items) {
    const existing = merged.get(item.product_id);
    if (existing) {
      existing.quantity += item.quantity;
      if (existing.unit_price === undefined) existing.unit_price = item.unit_price;
    } else {
      merged.set(item.product_id, {
        product_id: item.product_id,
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
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  async findAll(query: OrderQueryDto): Promise<{ data: OrderListItem[]; meta: ListMeta }> {
    const qb = this.orders
      .createQueryBuilder('o')
      .leftJoinAndSelect('o.customer', 'customer')
      .leftJoinAndSelect('o.warehouse', 'warehouse')
      .leftJoinAndSelect('o.user', 'user');
    this.applyFilters(qb, query);

    const total = await qb.getCount();

    qb.orderBy('o.created_at', 'DESC').offset(query.skip).limit(query.limit);
    const rows = await qb.getMany();

    const itemCounts = await this.itemCountsFor(rows.map((row) => row.id));
    const data: OrderListItem[] = rows.map((order) => ({
      ...pickOrder(order),
      customer: order.customer ? this.pickCustomer(order.customer) : undefined,
      warehouse: order.warehouse ? this.pickWarehouse(order.warehouse) : undefined,
      user: order.user ? this.pickUser(order.user) : undefined,
      item_count: itemCounts.get(order.id) ?? 0,
    }));

    return paginated(data, total, query);
  }

  async findOne(id: number): Promise<OrderDetail> {
    return this.loadDetail(this.dataSource.manager, id);
  }

  /** `POST /orders` — brief 5-bo'lim, 1-9 qoidalar. Hammasi bitta tranzaksiyada. */
  async create(dto: CreateOrderDto, currentUser: AuthUser): Promise<OrderDetail> {
    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException("Savat bo'sh — kamida bitta mahsulot qo'shing");
    }

    return this.dataSource.transaction(async (manager) => {
      const customer = await manager.findOne(Customer, { where: { id: dto.customer_id } });
      if (!customer) throw new NotFoundException('Mijoz topilmadi');

      const warehouse = await manager.findOne(Warehouse, { where: { id: dto.warehouse_id } });
      if (!warehouse) throw new NotFoundException('Ombor topilmadi');

      const mergedLines = mergeOrderItems(dto.items);

      // 4) Qoldiqni tekshirish — YOZISHDAN OLDIN, hamma qatorlar uchun.
      // Birorta qator yetarli bo'lmasa — shu yerda tashlanadi va butun
      // tranzaksiya (hali hech narsa yozilmagan) bekor bo'ladi.
      const prepared: PreparedLine[] = [];
      for (const line of mergedLines) {
        const product = await manager.findOne(Product, { where: { id: line.product_id } });
        if (!product) throw new BadRequestException(`Mahsulot topilmadi: ID ${line.product_id}`);

        const stock = await manager
          .getRepository(Stock)
          .createQueryBuilder('s')
          .setLock('pessimistic_write')
          .where('s.product_id = :productId', { productId: product.id })
          .andWhere('s.warehouse_id = :warehouseId', { warehouseId: warehouse.id })
          .getOne();

        const available = stock?.quantity ?? 0;
        if (available < line.quantity) {
          throw new ConflictException(`Omborda yetarli qoldiq yo'q: ${product.name}`);
        }

        prepared.push({
          product,
          stock: stock as Stock,
          quantity: line.quantity,
          unitPrice: line.unit_price ?? product.sale_price,
        });
      }

      // 5-6) Narxlar va summalar
      const itemRows = prepared.map((line) => ({
        product_id: line.product.id,
        quantity: line.quantity,
        unit_price: line.unitPrice,
        total_price: round2(line.quantity * line.unitPrice),
      }));
      const subtotal = round2(itemRows.reduce((sum, row) => sum + row.total_price, 0));
      const discount = Math.max(0, Math.min(dto.discount ?? 0, subtotal));
      const totalAmount = round2(subtotal - discount);

      // 7) Sotuv raqami — shu yildagi eng kattasidan +1 (qator lock bilan himoyalangan)
      const year = new Date().getFullYear();
      const lastOrder = await manager
        .getRepository(Order)
        .createQueryBuilder('o')
        .setLock('pessimistic_write')
        .where('o.order_number LIKE :prefix', { prefix: `SOT-${year}-%` })
        .orderBy('o.order_number', 'DESC')
        .getOne();
      const orderNumber = generateOrderNumber(year, lastOrder?.order_number ?? null);

      // 9) Dastlabki to'lov — total_amount dan oshmaydi
      const paidAmount = dto.payment ? Math.max(0, Math.min(round2(dto.payment.amount), totalAmount)) : 0;

      const order = await manager.save(
        manager.create(Order, {
          order_number: orderNumber,
          customer_id: customer.id,
          warehouse_id: warehouse.id,
          user_id: currentUser.id,
          status: OrderStatus.YANGI,
          payment_status: computePaymentStatus(totalAmount, paidAmount),
          subtotal,
          discount,
          total_amount: totalAmount,
          paid_amount: paidAmount,
          note: dto.note ?? null,
        }),
      );

      await manager.save(
        OrderItem,
        itemRows.map((row) => manager.create(OrderItem, { ...row, order_id: order.id })),
      );

      // 8) Qoldiqni kamaytirish + CHIQIM harakati
      for (const line of prepared) {
        line.stock.quantity = round3(line.stock.quantity - line.quantity);
        await manager.save(Stock, line.stock);

        await manager.save(
          StockMovement,
          manager.create(StockMovement, {
            product_id: line.product.id,
            warehouse_id: warehouse.id,
            type: MovementType.CHIQIM,
            quantity: line.quantity,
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
          }),
        );
      }

      // 11) Mijoz qarzini qayta hisoblash
      await this.recalcCustomerDebt(manager, customer.id);

      return this.loadDetail(manager, order.id);
    });
  }

  /** `PATCH /orders/:id/status` — bekor qilinganda qoldiq ortga qaytariladi (brief 5-bo'lim, 3-qoida) */
  async updateStatus(id: number, dto: UpdateOrderStatusDto, currentUser: AuthUser): Promise<OrderDetail> {
    return this.dataSource.transaction(async (manager) => {
      const order = await manager.findOne(Order, { where: { id } });
      if (!order) throw new NotFoundException('Sotuv topilmadi');

      if (order.status === OrderStatus.BEKOR_QILINGAN) {
        throw new ConflictException("Bekor qilingan sotuvning holatini o'zgartirib bo'lmaydi");
      }

      if (dto.status === OrderStatus.BEKOR_QILINGAN) {
        const items = await manager.find(OrderItem, { where: { order_id: order.id } });

        for (const item of items) {
          const stock = await manager
            .getRepository(Stock)
            .createQueryBuilder('s')
            .setLock('pessimistic_write')
            .where('s.product_id = :productId', { productId: item.product_id })
            .andWhere('s.warehouse_id = :warehouseId', { warehouseId: order.warehouse_id })
            .getOne();

          if (stock) {
            stock.quantity = round3(stock.quantity + item.quantity);
            await manager.save(Stock, stock);
          } else {
            await manager.save(
              Stock,
              manager.create(Stock, {
                product_id: item.product_id,
                warehouse_id: order.warehouse_id,
                quantity: item.quantity,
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
              product_id: item.product_id,
              warehouse_id: order.warehouse_id,
              type: MovementType.KIRIM,
              quantity: item.quantity,
              unit_price: item.unit_price,
              reference_type: MovementReference.ORDER,
              reference_id: order.id,
              note: `${order.order_number} bekor qilindi`,
              user_id: currentUser.id,
            }),
          );
        }
      }

      order.status = dto.status;
      await manager.save(order);

      await this.recalcCustomerDebt(manager, order.customer_id);

      return this.loadDetail(manager, order.id);
    });
  }

  /** `POST /orders/:id/payments` */
  async addPayment(id: number, dto: AddPaymentDto, currentUser: AuthUser): Promise<OrderDetail> {
    if (dto.amount <= 0) {
      throw new BadRequestException("To'lov summasi noldan katta bo'lishi kerak");
    }

    return this.dataSource.transaction(async (manager) => {
      const order = await manager.findOne(Order, { where: { id } });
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
        }),
      );

      order.paid_amount = round2(order.paid_amount + dto.amount);
      order.payment_status = computePaymentStatus(order.total_amount, order.paid_amount);
      await manager.save(order);

      await this.recalcCustomerDebt(manager, order.customer_id);

      return this.loadDetail(manager, order.id);
    });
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

  private async loadDetail(manager: EntityManager, id: number): Promise<OrderDetail> {
    const order = await manager.findOne(Order, {
      where: { id },
      relations: {
        customer: true,
        warehouse: true,
        user: true,
        items: { product: { unit: true } },
        payments: { user: true },
      },
    });
    if (!order) throw new NotFoundException('Sotuv topilmadi');
    return this.toDetail(order);
  }

  private toDetail(order: Order): OrderDetail {
    return {
      ...pickOrder(order),
      customer: order.customer ? this.pickCustomer(order.customer) : undefined,
      warehouse: order.warehouse ? this.pickWarehouse(order.warehouse) : undefined,
      user: order.user ? this.pickUser(order.user) : undefined,
      items: order.items?.map((item) => ({
        id: item.id,
        order_id: item.order_id,
        product_id: item.product_id,
        quantity: item.quantity,
        unit_price: item.unit_price,
        total_price: item.total_price,
        product: item.product
          ? { id: item.product.id, name: item.product.name, sku: item.product.sku, unit: item.product.unit }
          : undefined,
      })),
      payments: order.payments?.map((payment) => ({
        id: payment.id,
        order_id: payment.order_id,
        amount: payment.amount,
        method: payment.method,
        user_id: payment.user_id,
        paid_at: payment.paid_at,
        note: payment.note,
        user: payment.user ? this.pickUser(payment.user) : undefined,
      })),
    };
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

  private applyFilters(qb: SelectQueryBuilder<Order>, query: OrderQueryDto): void {
    if (query.status) qb.andWhere('o.status = :status', { status: query.status });
    if (query.paymentStatus) qb.andWhere('o.payment_status = :paymentStatus', { paymentStatus: query.paymentStatus });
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

  private pickCustomer(customer: Customer): CustomerBrief {
    return { id: customer.id, full_name: customer.full_name, type: customer.type, phone: customer.phone };
  }

  private pickWarehouse(warehouse: Warehouse): WarehouseBrief {
    return { id: warehouse.id, name: warehouse.name };
  }

  private pickUser(user: User): UserBrief {
    return { id: user.id, full_name: user.full_name };
  }
}
