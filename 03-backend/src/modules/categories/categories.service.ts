import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Category, Product } from '../../database/entities/index.js';
import { addStableOrder, paginated, type AuthUser } from '../../common/index.js';
import type { CreateCategoryDto } from './dto/create-category.dto.js';
import type { UpdateCategoryDto } from './dto/update-category.dto.js';
import type { QueryCategoryDto } from './dto/query-category.dto.js';
import { slugify, uniqueSlug } from './slug.util.js';

/** `sortBy` orqali qabul qilinadigan ustunlar — ixtiyoriy SQL in'ektsiyasining oldini oladi. */
const SORTABLE_COLUMNS = new Set(['id', 'name', 'created_at']);

export interface CategoryListItem {
  id: number;
  name: string;
  slug: string;
  parent_id: number | null;
  parent: { id: number; name: string } | null;
  description: string | null;
  created_at: Date;
  product_count: number;
}

/** Brief 4.2 / 6-bo'lim B — kategoriyalar CRUD (ierarxik). */
@Injectable()
export class CategoriesService {
  constructor(
    @InjectRepository(Category) private readonly categoryRepo: Repository<Category>,
    @InjectRepository(Product) private readonly productRepo: Repository<Product>,
  ) {}

  async findAll(dto: QueryCategoryDto, currentUser: AuthUser) {
    const qb = this.categoryRepo
      .createQueryBuilder('c')
      .leftJoinAndSelect('c.parent', 'parent')
      // MT-02/MT-03 — `storeId` FAQAT tokendan (`@CurrentUser()`), hech
      // qachon so'rov parametridan.
      .where('c.store_id = :storeId', { storeId: currentUser.storeId });

    if (dto.onlyRoot) qb.andWhere('c.parent_id IS NULL');
    if (dto.search) qb.andWhere('c.name ILIKE :search', { search: `%${dto.search}%` });

    const sortColumn = dto.sortBy && SORTABLE_COLUMNS.has(dto.sortBy) ? dto.sortBy : 'created_at';
    const sortOrder = dto.sortOrder ?? 'DESC';
    qb.orderBy(`c.${sortColumn}`, sortOrder)
      .skip(dto.skip)
      .take(dto.limit ?? 20);
    addStableOrder(qb, 'c.id', sortOrder);

    const [rows, total] = await qb.getManyAndCount();
    const counts = await this.countProducts(rows.map((row) => row.id));

    const items: CategoryListItem[] = rows.map((row) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      parent_id: row.parent_id,
      parent: row.parent ? { id: row.parent.id, name: row.parent.name } : null,
      description: row.description,
      created_at: row.created_at,
      product_count: counts.get(row.id) ?? 0,
    }));

    return paginated(items, total, dto);
  }

  async create(dto: CreateCategoryDto, currentUser: AuthUser): Promise<Category> {
    const storeId = currentUser.storeId!;
    if (dto.parent_id !== undefined) await this.assertParentExists(dto.parent_id, storeId);

    const slug = await this.generateUniqueSlug(dto.name, storeId);
    const category = this.categoryRepo.create({
      store_id: storeId,
      name: dto.name,
      slug,
      parent_id: dto.parent_id ?? null,
      description: dto.description ?? null,
    });
    return this.categoryRepo.save(category);
  }

  async update(id: number, dto: UpdateCategoryDto, currentUser: AuthUser): Promise<Category> {
    const storeId = currentUser.storeId!;
    const category = await this.findOneOrFail(id, storeId);

    if (dto.parent_id !== undefined) {
      await this.assertParentExists(dto.parent_id, storeId);
      await this.assertNotSelfOrDescendant(id, dto.parent_id, storeId);
      category.parent_id = dto.parent_id;
    }

    if (dto.name !== undefined && dto.name !== category.name) {
      category.name = dto.name;
      category.slug = await this.generateUniqueSlug(dto.name, storeId, id);
    }

    if (dto.description !== undefined) category.description = dto.description;

    return this.categoryRepo.save(category);
  }

  async remove(id: number, currentUser: AuthUser): Promise<{ success: true; message: string }> {
    const storeId = currentUser.storeId!;
    await this.findOneOrFail(id, storeId);

    const productCount = await this.productRepo.count({ where: { category_id: id, store_id: storeId } });
    if (productCount > 0) {
      throw new ConflictException("Bu kategoriyada mahsulotlar bor — avval ularni ko'chiring yoki o'chiring");
    }

    await this.categoryRepo.delete(id);
    return { success: true, message: "Kategoriya o'chirildi" };
  }

  /** MT-03 — boshqa do'kon kategoriyasini `id` orqali "taxmin qilib" so'rash → 404. */
  private async findOneOrFail(id: number, storeId: number): Promise<Category> {
    const category = await this.categoryRepo.findOne({ where: { id, store_id: storeId } });
    if (!category) throw new NotFoundException('Kategoriya topilmadi');
    return category;
  }

  private async assertParentExists(parentId: number, storeId: number): Promise<void> {
    const parent = await this.categoryRepo.findOne({ where: { id: parentId, store_id: storeId } });
    if (!parent) throw new NotFoundException('Ota kategoriya topilmadi');
  }

  /** PATCH da kategoriya o'zini yoki o'z avlodini ota qilib ko'rsatishini oldini oladi. */
  private async assertNotSelfOrDescendant(categoryId: number, parentId: number, storeId: number): Promise<void> {
    if (parentId === categoryId) {
      throw new BadRequestException("Kategoriya o'zini yoki o'z ichki kategoriyasini ota qilib ololmaydi");
    }
    const descendantIds = await this.collectDescendantIds(categoryId, storeId);
    if (descendantIds.includes(parentId)) {
      throw new BadRequestException("Kategoriya o'zini yoki o'z ichki kategoriyasini ota qilib ololmaydi");
    }
  }

  private async collectDescendantIds(categoryId: number, storeId: number): Promise<number[]> {
    const children = await this.categoryRepo.find({ where: { parent_id: categoryId, store_id: storeId } });
    const ids = children.map((child) => child.id);
    for (const child of children) {
      ids.push(...(await this.collectDescendantIds(child.id, storeId)));
    }
    return ids;
  }

  private async generateUniqueSlug(name: string, storeId: number, excludeId?: number): Promise<string> {
    const base = slugify(name);
    const qb = this.categoryRepo.createQueryBuilder('c').select('c.slug', 'slug').where('c.store_id = :storeId', { storeId });
    if (excludeId !== undefined) qb.andWhere('c.id != :excludeId', { excludeId });
    const rows = await qb.getRawMany<{ slug: string }>();
    return uniqueSlug(base, rows.map((row) => row.slug));
  }

  private async countProducts(categoryIds: number[]): Promise<Map<number, number>> {
    const counts = new Map<number, number>();
    if (categoryIds.length === 0) return counts;

    const rows = await this.productRepo
      .createQueryBuilder('p')
      .select('p.category_id', 'categoryId')
      .addSelect('COUNT(*)', 'count')
      .where('p.category_id IN (:...categoryIds)', { categoryIds })
      .groupBy('p.category_id')
      .getRawMany<{ categoryId: number; count: string }>();

    for (const row of rows) counts.set(Number(row.categoryId), Number(row.count));
    return counts;
  }
}
