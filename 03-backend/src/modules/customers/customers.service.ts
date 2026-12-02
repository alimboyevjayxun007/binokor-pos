import {
  BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository, SelectQueryBuilder } from 'typeorm';
import {
  Customer, CustomerType, Order, OrderStatus, Payment, PaymentType, UserRole,
} from '../../database/entities/index.js';
import { addStableOrder, paginated, type AuthUser, type ListMeta } from '../../common/index.js';
import { canSeeCustomerContact } from '../../common/customer-pii.util.js';
import type {
  CreateCustomerDto, CustomerPaymentDto, CustomerQueryDto, UpdateCustomerDto,
} from './dto/customer.dto.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
// RET-04 — sof funksiya, `OrdersService` bilan BIR XIL qoida (payment_status
// hisobi ikki joyda farqlanib qolmasligi uchun; DI orqali emas, faqat
// funksiya import qilinadi — modullar orasida bog'liqlik hosil bo'lmaydi).
import { computePaymentStatus } from '../orders/payment-status.util.js';

/** Mijoz + hisoblangan statistika (brief talabi: har bir mijoz uchun) */
/**
 * Mijoz javobi — entity maydonlari + sotuvlardan hisoblangan ko'rsatkichlar.
 *
 * `Customer & {...}` o'rniga maydonlar aniq sanab chiqilgan, chunki javob
 * `{ ...customer }` spread bilan emas, aniq moslashtirish bilan quriladi
 * (spread entity prototipini yo'qotadi va `class-transformer` dekoratorlari
 * ishlamay qoladi).
 */
export interface CustomerWithStats {
  id: number;
  full_name: string;
  type: Customer['type'];
  /**
   * PII niqoblash qoidalari (ACCEPTANCE.md, B-bo'lim) — OMBORCHI uchun
   * `phone`/`email`/`address`/`inn` javobdan BUTUNLAY olib tashlanadi
   * (`withStats` dagi `delete`ga qarang), shuning uchun bu to'rttasi
   * ixtiyoriy.
   */
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  inn?: string | null;
  debt: number;
  /** RET-02 — mijoz narx toifasi (PII emas, hamma rolga ko'rinadi). */
  price_type: Customer['price_type'];
  /** RET-03 — kredit limiti (`0` = limitsiz) va nasiya to'lov muddati (kun). */
  debt_limit: number;
  default_payment_days: number;
  is_anonymized: boolean;
  created_at: Date;
  updated_at: Date;
  order_count: number;
  total_purchase: number;
  last_order_at: Date | null;
}

type ContactFields = Partial<Pick<Customer, 'phone' | 'email' | 'address' | 'inn'>>;

/** Write responses: contact fields are absent for roles that may not see them. */
export type CustomerResponse = Omit<Customer, keyof ContactFields> & ContactFields;

/** Pulni 2 kasr xonaga yaxlitlaydi (`orders.service.ts`dagi `round2` bilan bir xil qoida). */
const round2 = (value: number): number => Math.round(value * 100) / 100;

/** `sortBy` qiymati ruxsat etilgan SQL ustunga xavfsiz moslanadi. */
const SORTABLE_COLUMNS: Record<string, string> = {
  created_at: 'c.created_at',
  debt: 'c.debt',
  total_purchase: 'total_purchase',
  full_name: 'c.full_name',
};

interface OrderStatsRaw {
  order_count: string | null;
  total_purchase: string | null;
  last_order_at: Date | null;
}

@Injectable()
export class CustomersService {
  constructor(
    @InjectRepository(Customer) private readonly customers: Repository<Customer>,
    @InjectRepository(Order) private readonly orders: Repository<Order>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly auditLogs: AuditLogsService,
  ) {}

  async findAll(query: CustomerQueryDto, currentUser: AuthUser): Promise<{ data: CustomerWithStats[]; meta: ListMeta }> {
    const role = currentUser.role;
    const countQb = this.customers.createQueryBuilder('c').where('c.store_id = :storeId', { storeId: currentUser.storeId });
    this.applyFilters(countQb, query, role);
    const total = await countQb.getCount();

    const qb = this.customers
      .createQueryBuilder('c')
      .where('c.store_id = :storeId', { storeId: currentUser.storeId })
      .leftJoin('c.orders', 'o', 'o.status != :cancelled', { cancelled: OrderStatus.BEKOR_QILINGAN })
      .addSelect('COUNT(DISTINCT o.id)', 'order_count')
      .addSelect('COALESCE(SUM(o.total_amount), 0)', 'total_purchase')
      .addSelect('MAX(o.created_at)', 'last_order_at')
      .groupBy('c.id');
    this.applyFilters(qb, query, role);

    const sortColumn = SORTABLE_COLUMNS[query.sortBy ?? ''] ?? 'c.created_at';
    const sortOrder = query.sortOrder ?? 'DESC';
    qb.orderBy(sortColumn, sortOrder)
      .offset(query.skip)
      .limit(query.limit);
    addStableOrder(qb, 'c.id', sortOrder);

    const { entities, raw } = await qb.getRawAndEntities<OrderStatsRaw>();
    const rows: CustomerWithStats[] = entities.map((customer, index) =>
      this.withStats(customer, raw[index], role),
    );

    return paginated(rows, total, query);
  }

  async findOne(id: number, currentUser: AuthUser): Promise<CustomerWithStats> {
    const role = currentUser.role;
    const customer = await this.customers.findOne({ where: { id, store_id: currentUser.storeId ?? -1 } });
    if (!customer) throw new NotFoundException('Mijoz topilmadi');

    const stats = await this.orders
      .createQueryBuilder('o')
      .select('COUNT(o.id)', 'order_count')
      .addSelect('COALESCE(SUM(o.total_amount), 0)', 'total_purchase')
      .addSelect('MAX(o.created_at)', 'last_order_at')
      .where('o.customer_id = :id', { id })
      .andWhere('o.status != :cancelled', { cancelled: OrderStatus.BEKOR_QILINGAN })
      .getRawOne<OrderStatsRaw>();

    return this.withStats(customer, stats ?? null, role);
  }

  async create(dto: CreateCustomerDto, currentUser: AuthUser): Promise<CustomerResponse> {
    const customer = this.customers.create({
      store_id: currentUser.storeId!,
      full_name: dto.full_name,
      type: dto.type ?? CustomerType.JISMONIY,
      phone: dto.phone ?? null,
      email: dto.email ?? null,
      address: dto.address ?? null,
      inn: dto.inn ?? null,
      price_type: dto.price_type ?? undefined,
      debt_limit: dto.debt_limit ?? undefined,
      default_payment_days: dto.default_payment_days ?? undefined,
    });
    return this.maskContact(await this.customers.save(customer), currentUser.role);
  }

  async update(id: number, dto: UpdateCustomerDto, currentUser: AuthUser): Promise<CustomerResponse> {
    const customer = await this.customers.findOne({ where: { id, store_id: currentUser.storeId ?? -1 } });
    if (!customer) throw new NotFoundException('Mijoz topilmadi');

    if (dto.full_name !== undefined) customer.full_name = dto.full_name;
    if (dto.type !== undefined) customer.type = dto.type;
    if (dto.phone !== undefined) customer.phone = dto.phone;
    if (dto.email !== undefined) customer.email = dto.email;
    if (dto.address !== undefined) customer.address = dto.address;
    if (dto.inn !== undefined) customer.inn = dto.inn;
    if (dto.price_type !== undefined) customer.price_type = dto.price_type;
    if (dto.debt_limit !== undefined) customer.debt_limit = dto.debt_limit;
    if (dto.default_payment_days !== undefined) customer.default_payment_days = dto.default_payment_days;

    return this.maskContact(await this.customers.save(customer), currentUser.role);
  }

  /**
   * RET-04 (ACCEPTANCE.md, D-bo'lim) — `POST /customers/:id/payments`.
   *
   * Qabul qilingan summa mijozning ENG ESKI (`created_at ASC`)
   * to'lanmagan buyurtmalarini FIFO tartibida ketma-ket yopadi, har biriga
   * ALOHIDA `payments` yozuvi (`order_id` bilan) — kassir qaysi buyurtmaga
   * qancha to'lov tushganini keyin aniq ko'ra oladi. Umumiy qarzdan ortiq
   * summa va ochiq buyurtma yo'qligi — ikkisi ham `409` (tranzaksiya bekor,
   * hech narsa yozilmaydi).
   */
  async payDebt(id: number, dto: CustomerPaymentDto, actor: AuthUser): Promise<CustomerWithStats> {
    // The lump payment writes order payments, so it also needs the order payment
    // permission: revoking `orders.payments.create` must close this path too.
    if (!(actor.permissions ?? []).includes('orders.payments.create')) {
      throw new ForbiddenException("Buyurtmaga to'lov qabul qilish ruxsatingiz yo'q");
    }
    if (dto.amount <= 0) {
      throw new BadRequestException("To'lov summasi noldan katta bo'lishi kerak");
    }

    await this.dataSource.transaction(async (manager) => {
      const customer = await manager.findOne(Customer, { where: { id, store_id: actor.storeId ?? -1 } });
      if (!customer) throw new NotFoundException('Mijoz topilmadi');

      // Eng eskisi birinchi (FIFO) — `pessimistic_write`: shu mijozning
      // buyurtmalariga boshqa to'lov/bekor qilish bir vaqtda tegmasligi uchun.
      const openOrders = await manager
        .getRepository(Order)
        .createQueryBuilder('o')
        .setLock('pessimistic_write')
        .where('o.customer_id = :id', { id })
        .andWhere('o.status != :cancelled', { cancelled: OrderStatus.BEKOR_QILINGAN })
        .andWhere('o.total_amount > o.paid_amount')
        .orderBy('o.created_at', 'ASC')
        .getMany();

      if (openOrders.length === 0) {
        throw new ConflictException("Bu mijozning to'lanmagan buyurtmalari yo'q");
      }

      const totalDebt = round2(
        openOrders.reduce((sum, order) => sum + (order.total_amount - order.paid_amount), 0),
      );
      if (dto.amount > totalDebt) {
        throw new ConflictException(`To'lov umumiy qarzdan ko'p: umumiy qarz ${totalDebt}`);
      }

      let remaining = round2(dto.amount);
      for (const order of openOrders) {
        if (remaining <= 0) break;
        const orderRemaining = round2(order.total_amount - order.paid_amount);
        const applied = Math.min(remaining, orderRemaining);
        if (applied <= 0) continue;

        await manager.save(
          Payment,
          manager.create(Payment, {
            order_id: order.id,
            amount: applied,
            method: dto.method,
            user_id: actor.id,
            note: dto.note ?? null,
            type: PaymentType.TOLOV,
          }),
        );

        order.paid_amount = round2(order.paid_amount + applied);
        order.payment_status = computePaymentStatus(order.total_amount, order.paid_amount);
        await manager.save(order);

        remaining = round2(remaining - applied);
      }

      await this.recalcDebt(manager, id);
    });

    return this.findOne(id, actor);
  }

  async remove(id: number, currentUser: AuthUser): Promise<void> {
    const customer = await this.customers.findOne({ where: { id, store_id: currentUser.storeId ?? -1 } });
    if (!customer) throw new NotFoundException('Mijoz topilmadi');

    const hasOrders = await this.orders.exists({ where: { customer_id: id } });
    if (hasOrders) {
      throw new ConflictException("Bu mijozning sotuvlari bor — o'chirib bo'lmaydi");
    }

    await this.customers.remove(customer);
  }

  /**
   * O'RQ-547 — anonimlashtirish (sotuv tarixi bor mijoz uchun jismoniy
   * o'chirishning o'rnini bosadi). `debt`/sotuv/to'lov tarixi O'ZGARMAYDI —
   * faqat shaxsiy maydonlar tozalanadi.
   */
  async anonymize(id: number, actor: AuthUser): Promise<CustomerResponse> {
    const customer = await this.customers.findOne({ where: { id, store_id: actor.storeId ?? -1 } });
    if (!customer) throw new NotFoundException('Mijoz topilmadi');

    if (customer.is_anonymized) {
      throw new ConflictException('Bu mijoz allaqachon anonimlashtirilgan');
    }

    customer.full_name = `O'chirilgan mijoz #${customer.id}`;
    customer.phone = null;
    customer.email = null;
    customer.address = null;
    customer.inn = null;
    customer.is_anonymized = true;

    const saved = await this.customers.save(customer);

    // SYS-02 — aniq amal nomi bilan audit yozuvi. Global `AuditInterceptor`
    // shu so'rovni baribir umumiy "UPDATE" sifatida ham yozadi — bu YANA
    // bitta, izlab topish oson aniq yozuv (duplikatsiya zararli emas).
    await this.auditLogs.record({
      user_id: actor.id,
      user_role: actor.role,
      action: 'CUSTOMER_ANONYMIZED',
      entity: 'customers',
      entity_id: String(id),
      method: 'PATCH',
      path: `/customers/${id}/anonymize`,
      status_code: 200,
      ip_address: null,
      user_agent: null,
      summary: null,
    });

    return this.maskContact(saved, actor.role);
  }

  /** Mijozning `debt`ini qayta hisoblaydi (`orders.service.ts`dagi `recalcCustomerDebt` bilan bir xil). */
  private async recalcDebt(manager: EntityManager, customerId: number): Promise<void> {
    const result = await manager
      .getRepository(Order)
      .createQueryBuilder('o')
      .select('COALESCE(SUM(o.total_amount - o.paid_amount), 0)', 'debt')
      .where('o.customer_id = :customerId', { customerId })
      .andWhere('o.status != :cancelled', { cancelled: OrderStatus.BEKOR_QILINGAN })
      .getRawOne<{ debt: string }>();

    await manager.update(Customer, customerId, { debt: round2(Number(result?.debt ?? 0)) });
  }

  /** Qidiruv va filtrlarni so'rov quruvchisiga qo'llaydi (sanab/guruhlashdan oldin ham ishlatiladi). */
  private applyFilters(qb: SelectQueryBuilder<Customer>, query: CustomerQueryDto, role: UserRole): void {
    if (query.search) {
      // Matching a masked field would reveal it one character at a time.
      const columns = canSeeCustomerContact(role)
        ? ['c.full_name', 'c.phone', 'c.inn', 'c.email']
        : ['c.full_name'];
      qb.andWhere(`(${columns.map((column) => `${column} ILIKE :search`).join(' OR ')})`, {
        search: `%${query.search}%`,
      });
    }
    if (query.type) qb.andWhere('c.type = :type', { type: query.type });
    if (query.onlyDebtors) qb.andWhere('c.debt > 0');
  }

  /**
   * PII niqoblash qoidalari (ACCEPTANCE.md, B-bo'lim) — OMBORCHI mijozning
   * faqat ismi va qarzini ko'radi: `phone`/`email`/`address`/`inn` 403 emas,
   * maydon darajasida javobdan OLIB TASHLANADI (`null` emas).
   */
  private withStats(customer: Customer, stats: OrderStatsRaw | null, role: UserRole): CustomerWithStats {
    const item: CustomerWithStats = {
      id: customer.id,
      full_name: customer.full_name,
      type: customer.type,
      phone: customer.phone,
      email: customer.email,
      address: customer.address,
      inn: customer.inn,
      debt: customer.debt,
      price_type: customer.price_type,
      debt_limit: customer.debt_limit,
      default_payment_days: customer.default_payment_days,
      is_anonymized: customer.is_anonymized,
      created_at: customer.created_at,
      updated_at: customer.updated_at,
      order_count: Number(stats?.order_count ?? 0),
      total_purchase: Number(stats?.total_purchase ?? 0),
      last_order_at: stats?.last_order_at ?? null,
    };
    return this.maskContact(item, role);
  }

  /**
   * Field-level masking stays role based even when a write permission is
   * granted, so every response carrying a customer goes through here.
   */
  private maskContact<T extends ContactFields>(item: T, role: UserRole): T {
    if (!canSeeCustomerContact(role)) {
      delete item.phone;
      delete item.email;
      delete item.address;
      delete item.inn;
    }
    return item;
  }
}
