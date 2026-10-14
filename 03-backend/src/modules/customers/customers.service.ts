import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, SelectQueryBuilder } from 'typeorm';
import { Customer, CustomerType, Order, OrderStatus } from '../../database/entities/index.js';
import { paginated, type ListMeta } from '../../common/index.js';
import type { CreateCustomerDto, CustomerQueryDto, UpdateCustomerDto } from './dto/customer.dto.js';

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
  phone: string | null;
  email: string | null;
  address: string | null;
  inn: string | null;
  debt: number;
  created_at: Date;
  updated_at: Date;
  order_count: number;
  total_purchase: number;
  last_order_at: Date | null;
}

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
  ) {}

  async findAll(query: CustomerQueryDto): Promise<{ data: CustomerWithStats[]; meta: ListMeta }> {
    const countQb = this.customers.createQueryBuilder('c');
    this.applyFilters(countQb, query);
    const total = await countQb.getCount();

    const qb = this.customers
      .createQueryBuilder('c')
      .leftJoin('c.orders', 'o', 'o.status != :cancelled', { cancelled: OrderStatus.BEKOR_QILINGAN })
      .addSelect('COUNT(DISTINCT o.id)', 'order_count')
      .addSelect('COALESCE(SUM(o.total_amount), 0)', 'total_purchase')
      .addSelect('MAX(o.created_at)', 'last_order_at')
      .groupBy('c.id');
    this.applyFilters(qb, query);

    const sortColumn = SORTABLE_COLUMNS[query.sortBy ?? ''] ?? 'c.created_at';
    qb.orderBy(sortColumn, query.sortOrder ?? 'DESC')
      .offset(query.skip)
      .limit(query.limit);

    const { entities, raw } = await qb.getRawAndEntities<OrderStatsRaw>();
    const rows: CustomerWithStats[] = entities.map((customer, index) => this.withStats(customer, raw[index]));

    return paginated(rows, total, query);
  }

  async findOne(id: number): Promise<CustomerWithStats> {
    const customer = await this.customers.findOne({ where: { id } });
    if (!customer) throw new NotFoundException('Mijoz topilmadi');

    const stats = await this.orders
      .createQueryBuilder('o')
      .select('COUNT(o.id)', 'order_count')
      .addSelect('COALESCE(SUM(o.total_amount), 0)', 'total_purchase')
      .addSelect('MAX(o.created_at)', 'last_order_at')
      .where('o.customer_id = :id', { id })
      .andWhere('o.status != :cancelled', { cancelled: OrderStatus.BEKOR_QILINGAN })
      .getRawOne<OrderStatsRaw>();

    return this.withStats(customer, stats ?? null);
  }

  async create(dto: CreateCustomerDto): Promise<Customer> {
    const customer = this.customers.create({
      full_name: dto.full_name,
      type: dto.type ?? CustomerType.JISMONIY,
      phone: dto.phone ?? null,
      email: dto.email ?? null,
      address: dto.address ?? null,
      inn: dto.inn ?? null,
    });
    return this.customers.save(customer);
  }

  async update(id: number, dto: UpdateCustomerDto): Promise<Customer> {
    const customer = await this.customers.findOne({ where: { id } });
    if (!customer) throw new NotFoundException('Mijoz topilmadi');

    if (dto.full_name !== undefined) customer.full_name = dto.full_name;
    if (dto.type !== undefined) customer.type = dto.type;
    if (dto.phone !== undefined) customer.phone = dto.phone;
    if (dto.email !== undefined) customer.email = dto.email;
    if (dto.address !== undefined) customer.address = dto.address;
    if (dto.inn !== undefined) customer.inn = dto.inn;

    return this.customers.save(customer);
  }

  async remove(id: number): Promise<void> {
    const customer = await this.customers.findOne({ where: { id } });
    if (!customer) throw new NotFoundException('Mijoz topilmadi');

    const hasOrders = await this.orders.exists({ where: { customer_id: id } });
    if (hasOrders) {
      throw new ConflictException("Bu mijozning sotuvlari bor — o'chirib bo'lmaydi");
    }

    await this.customers.remove(customer);
  }

  /** Qidiruv va filtrlarni so'rov quruvchisiga qo'llaydi (sanab/guruhlashdan oldin ham ishlatiladi). */
  private applyFilters(qb: SelectQueryBuilder<Customer>, query: CustomerQueryDto): void {
    if (query.search) {
      qb.andWhere(
        '(c.full_name ILIKE :search OR c.phone ILIKE :search OR c.inn ILIKE :search OR c.email ILIKE :search)',
        { search: `%${query.search}%` },
      );
    }
    if (query.type) qb.andWhere('c.type = :type', { type: query.type });
    if (query.onlyDebtors) qb.andWhere('c.debt > 0');
  }

  private withStats(customer: Customer, stats: OrderStatsRaw | null): CustomerWithStats {
    return {
      id: customer.id,
      full_name: customer.full_name,
      type: customer.type,
      phone: customer.phone,
      email: customer.email,
      address: customer.address,
      inn: customer.inn,
      debt: customer.debt,
      created_at: customer.created_at,
      updated_at: customer.updated_at,
      order_count: Number(stats?.order_count ?? 0),
      total_purchase: Number(stats?.total_purchase ?? 0),
      last_order_at: stats?.last_order_at ?? null,
    };
  }
}
