import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Product, Supplier } from '../../database/entities/index.js';
import { paginated } from '../../common/index.js';
import type { CreateSupplierDto } from './dto/create-supplier.dto.js';
import type { UpdateSupplierDto } from './dto/update-supplier.dto.js';
import type { QuerySupplierDto } from './dto/query-supplier.dto.js';

/** `sortBy` orqali qabul qilinadigan ustunlar — ixtiyoriy SQL in'ektsiyasining oldini oladi. */
const SORTABLE_COLUMNS = new Set(['id', 'name', 'created_at']);

/** Yetkazib beruvchi javobi — entity + hisoblangan mahsulotlar soni. */
export interface SupplierResponse {
  id: number;
  name: string;
  contact_person: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  inn: string | null;
  is_active: boolean;
  created_at: Date;
  product_count: number;
}

/**
 * Entity'ni javob obyektiga aylantiradi.
 *
 * `{ ...supplier }` ko'rinishida yozmaymiz: spread entity nusxasining
 * prototipini yo'qotadi va `class-transformer` dekoratorlari (`@Exclude()`
 * kabi) ishlamay qoladi. Maydonlarni aniq sanab chiqish — qaysi ma'lumot
 * tashqariga chiqayotgani kodda ko'rinib turadi.
 */
function toResponse(supplier: Supplier, productCount: number): SupplierResponse {
  return {
    id: supplier.id,
    name: supplier.name,
    contact_person: supplier.contact_person,
    phone: supplier.phone,
    email: supplier.email,
    address: supplier.address,
    inn: supplier.inn,
    is_active: supplier.is_active,
    created_at: supplier.created_at,
    product_count: productCount,
  };
}

/** Brief 4.4 / 6-bo'lim C — yetkazib beruvchilar CRUD. */
@Injectable()
export class SuppliersService {
  constructor(
    @InjectRepository(Supplier) private readonly supplierRepo: Repository<Supplier>,
    @InjectRepository(Product) private readonly productRepo: Repository<Product>,
  ) {}

  async findAll(dto: QuerySupplierDto) {
    const qb = this.supplierRepo.createQueryBuilder('s');

    if (dto.isActive !== undefined) qb.andWhere('s.is_active = :isActive', { isActive: dto.isActive });
    if (dto.search) {
      qb.andWhere(
        '(s.name ILIKE :search OR s.phone ILIKE :search OR s.inn ILIKE :search OR s.contact_person ILIKE :search)',
        { search: `%${dto.search}%` },
      );
    }

    const sortColumn = dto.sortBy && SORTABLE_COLUMNS.has(dto.sortBy) ? dto.sortBy : 'created_at';
    qb.orderBy(`s.${sortColumn}`, dto.sortOrder ?? 'DESC')
      .skip(dto.skip)
      .take(dto.limit ?? 20);

    const [rows, total] = await qb.getManyAndCount();
    const counts = await this.countProducts(rows.map((row) => row.id));

    const items = rows.map((row) => toResponse(row, counts.get(row.id) ?? 0));
    return paginated(items, total, dto);
  }

  async findOne(id: number): Promise<SupplierResponse> {
    const supplier = await this.findOneOrFail(id);
    const productCount = await this.productRepo.count({ where: { supplier_id: id } });
    return toResponse(supplier, productCount);
  }

  async create(dto: CreateSupplierDto): Promise<Supplier> {
    const supplier = this.supplierRepo.create({
      name: dto.name,
      contact_person: dto.contact_person ?? null,
      phone: dto.phone ?? null,
      email: dto.email ?? null,
      address: dto.address ?? null,
      inn: dto.inn ?? null,
      is_active: dto.is_active ?? true,
    });
    return this.supplierRepo.save(supplier);
  }

  async update(id: number, dto: UpdateSupplierDto): Promise<Supplier> {
    const supplier = await this.findOneOrFail(id);

    if (dto.name !== undefined) supplier.name = dto.name;
    if (dto.contact_person !== undefined) supplier.contact_person = dto.contact_person;
    if (dto.phone !== undefined) supplier.phone = dto.phone;
    if (dto.email !== undefined) supplier.email = dto.email;
    if (dto.address !== undefined) supplier.address = dto.address;
    if (dto.inn !== undefined) supplier.inn = dto.inn;
    if (dto.is_active !== undefined) supplier.is_active = dto.is_active;

    return this.supplierRepo.save(supplier);
  }

  async remove(id: number): Promise<{ success: true; message: string }> {
    await this.findOneOrFail(id);

    const productCount = await this.productRepo.count({ where: { supplier_id: id } });
    if (productCount > 0) {
      throw new ConflictException("Bu yetkazib beruvchining mahsulotlari bor — avval ularni o'zgartiring");
    }

    await this.supplierRepo.delete(id);
    return { success: true, message: "Yetkazib beruvchi o'chirildi" };
  }

  private async findOneOrFail(id: number): Promise<Supplier> {
    const supplier = await this.supplierRepo.findOne({ where: { id } });
    if (!supplier) throw new NotFoundException('Yetkazib beruvchi topilmadi');
    return supplier;
  }

  private async countProducts(supplierIds: number[]): Promise<Map<number, number>> {
    const counts = new Map<number, number>();
    if (supplierIds.length === 0) return counts;

    const rows = await this.productRepo
      .createQueryBuilder('p')
      .select('p.supplier_id', 'supplierId')
      .addSelect('COUNT(*)', 'count')
      .where('p.supplier_id IN (:...supplierIds)', { supplierIds })
      .groupBy('p.supplier_id')
      .getRawMany<{ supplierId: number; count: string }>();

    for (const row of rows) counts.set(Number(row.supplierId), Number(row.count));
    return counts;
  }
}
