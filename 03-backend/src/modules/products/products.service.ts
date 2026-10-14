import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import {
  Category, OrderItem, Product, Stock, Supplier, Unit, Warehouse,
} from '../../database/entities/index.js';
import { paginated, type PaginationDto } from '../../common/index.js';
import type { CreateProductDto } from './dto/create-product.dto.js';
import type { UpdateProductDto } from './dto/update-product.dto.js';
import type { QueryProductDto } from './dto/query-product.dto.js';
import { productStockLevel, type StockLevel } from '../../common/index.js';

/** `sortBy` orqali qabul qilinadigan ustunlar — ixtiyoriy SQL in'ektsiyasining oldini oladi. */
const SORTABLE_COLUMNS = new Set(['id', 'name', 'sku', 'sale_price', 'purchase_price', 'created_at']);

export interface ProductListItem {
  id: number;
  sku: string;
  name: string;
  category: { id: number; name: string } | null;
  unit: { id: number; name: string; short_name: string } | null;
  supplier: { id: number; name: string } | null;
  purchase_price: number;
  sale_price: number;
  min_stock: number;
  description: string | null;
  image_url: string | null;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
  total_stock: number;
  stock_level: StockLevel;
}

export interface StockBreakdownItem {
  warehouse_id: number;
  warehouse_name: string;
  quantity: number;
}

/** Brief 4.6 / 6-bo'lim D — mahsulotlar CRUD (eng muhimi). */
@Injectable()
export class ProductsService {
  constructor(
    @InjectRepository(Product) private readonly productRepo: Repository<Product>,
    @InjectRepository(Category) private readonly categoryRepo: Repository<Category>,
    @InjectRepository(Unit) private readonly unitRepo: Repository<Unit>,
    @InjectRepository(Supplier) private readonly supplierRepo: Repository<Supplier>,
    @InjectRepository(Stock) private readonly stockRepo: Repository<Stock>,
    @InjectRepository(OrderItem) private readonly orderItemRepo: Repository<OrderItem>,
    private readonly dataSource: DataSource,
  ) {}

  async findAll(dto: QueryProductDto) {
    const qb = await this.buildBaseQuery(dto);
    const products = await qb.getMany();
    const withStock = await this.attachStockInfo(products);

    const filtered = dto.stockLevel
      ? withStock.filter((item) => item.stock_level === dto.stockLevel)
      : withStock;

    return this.paginateInMemory(filtered, dto);
  }

  /** Kritik qoldiqdagi mahsulotlar — eng kritiklari (eng katta kamomad) birinchi. */
  async findLowStock(dto: PaginationDto) {
    const products = await this.productRepo
      .createQueryBuilder('p')
      .leftJoinAndSelect('p.category', 'category')
      .leftJoinAndSelect('p.unit', 'unit')
      .leftJoinAndSelect('p.supplier', 'supplier')
      .where('p.is_active = true')
      .getMany();

    const withStock = await this.attachStockInfo(products);
    const critical = withStock
      .filter((item) => item.stock_level === 'KRITIK')
      .sort((a, b) => b.min_stock - b.total_stock - (a.min_stock - a.total_stock));

    return this.paginateInMemory(critical, dto);
  }

  async findOne(id: number): Promise<ProductListItem & { stock: StockBreakdownItem[] }> {
    const product = await this.productRepo.findOne({
      where: { id },
      relations: { category: true, unit: true, supplier: true },
    });
    if (!product) throw new NotFoundException('Mahsulot topilmadi');

    const stockRows = await this.stockRepo.find({
      where: { product_id: id },
      relations: { warehouse: true },
    });

    return {
      ...this.mapToListItem(product, stockRows.map((row) => row.quantity)),
      stock: stockRows.map((row) => ({
        warehouse_id: row.warehouse_id,
        warehouse_name: row.warehouse?.name ?? '',
        quantity: row.quantity,
      })),
    };
  }

  async create(dto: CreateProductDto): Promise<ProductListItem & { stock: StockBreakdownItem[] }> {
    const existing = await this.productRepo.findOne({ where: { sku: dto.sku } });
    if (existing) throw new ConflictException(`Bu SKU allaqachon mavjud: ${dto.sku}`);

    const category = await this.categoryRepo.findOne({ where: { id: dto.category_id } });
    if (!category) throw new NotFoundException('Kategoriya topilmadi');

    const unit = await this.unitRepo.findOne({ where: { id: dto.unit_id } });
    if (!unit) throw new NotFoundException("O'lchov birligi topilmadi");

    if (dto.supplier_id !== undefined) {
      const supplier = await this.supplierRepo.findOne({ where: { id: dto.supplier_id } });
      if (!supplier) throw new NotFoundException('Yetkazib beruvchi topilmadi');
    }

    const productId = await this.dataSource.transaction(async (manager) => {
      const product = manager.create(Product, {
        sku: dto.sku,
        name: dto.name,
        category_id: dto.category_id,
        unit_id: dto.unit_id,
        supplier_id: dto.supplier_id ?? null,
        purchase_price: dto.purchase_price,
        sale_price: dto.sale_price,
        min_stock: dto.min_stock,
        description: dto.description ?? null,
        is_active: dto.is_active ?? true,
      });
      const saved = await manager.save(product);

      // Yangi mahsulot BARCHA omborlarda 0 qoldiqli qator bilan boshlanadi
      // (brief D) — shu bilan `GET /products/:id` va stock hisobotlari
      // doim barcha omborlarni ko'rsatadi, qo'shimcha NULL tekshirishsiz.
      const warehouses = await manager.find(Warehouse);
      if (warehouses.length > 0) {
        const stockRows = warehouses.map((warehouse) =>
          manager.create(Stock, { product_id: saved.id, warehouse_id: warehouse.id, quantity: 0 }),
        );
        await manager.save(stockRows);
      }

      return saved.id;
    });

    return this.findOne(productId);
  }

  async update(id: number, dto: UpdateProductDto): Promise<ProductListItem & { stock: StockBreakdownItem[] }> {
    const product = await this.productRepo.findOne({ where: { id } });
    if (!product) throw new NotFoundException('Mahsulot topilmadi');

    if (dto.sku !== undefined && dto.sku !== product.sku) {
      const existing = await this.productRepo.findOne({ where: { sku: dto.sku } });
      if (existing) throw new ConflictException(`Bu SKU allaqachon mavjud: ${dto.sku}`);
      product.sku = dto.sku;
    }

    if (dto.category_id !== undefined) {
      const category = await this.categoryRepo.findOne({ where: { id: dto.category_id } });
      if (!category) throw new NotFoundException('Kategoriya topilmadi');
      product.category_id = dto.category_id;
    }

    if (dto.unit_id !== undefined) {
      const unit = await this.unitRepo.findOne({ where: { id: dto.unit_id } });
      if (!unit) throw new NotFoundException("O'lchov birligi topilmadi");
      product.unit_id = dto.unit_id;
    }

    if (dto.supplier_id !== undefined) {
      const supplier = await this.supplierRepo.findOne({ where: { id: dto.supplier_id } });
      if (!supplier) throw new NotFoundException('Yetkazib beruvchi topilmadi');
      product.supplier_id = dto.supplier_id;
    }

    if (dto.name !== undefined) product.name = dto.name;
    if (dto.purchase_price !== undefined) product.purchase_price = dto.purchase_price;
    if (dto.sale_price !== undefined) product.sale_price = dto.sale_price;
    if (dto.min_stock !== undefined) product.min_stock = dto.min_stock;
    if (dto.description !== undefined) product.description = dto.description;
    if (dto.is_active !== undefined) product.is_active = dto.is_active;

    await this.productRepo.save(product);
    return this.findOne(id);
  }

  async remove(id: number): Promise<{ success: true; message: string }> {
    const product = await this.productRepo.findOne({ where: { id } });
    if (!product) throw new NotFoundException('Mahsulot topilmadi');

    const orderItemCount = await this.orderItemRepo.count({ where: { product_id: id } });
    if (orderItemCount > 0) {
      throw new ConflictException("Bu mahsulot sotuvlarda ishtirok etgan — o'chirish o'rniga nofaol qiling");
    }

    await this.productRepo.delete(id);
    return { success: true, message: "Mahsulot o'chirildi" };
  }

  private async buildBaseQuery(dto: QueryProductDto) {
    const qb = this.productRepo
      .createQueryBuilder('p')
      .leftJoinAndSelect('p.category', 'category')
      .leftJoinAndSelect('p.unit', 'unit')
      .leftJoinAndSelect('p.supplier', 'supplier');

    if (dto.categoryId !== undefined) {
      const categoryIds = await this.collectCategoryIds(dto.categoryId);
      qb.andWhere('p.category_id IN (:...categoryIds)', { categoryIds });
    }
    if (dto.supplierId !== undefined) qb.andWhere('p.supplier_id = :supplierId', { supplierId: dto.supplierId });
    if (dto.isActive !== undefined) qb.andWhere('p.is_active = :isActive', { isActive: dto.isActive });
    if (dto.search) qb.andWhere('(p.name ILIKE :search OR p.sku ILIKE :search)', { search: `%${dto.search}%` });

    const sortColumn = dto.sortBy && SORTABLE_COLUMNS.has(dto.sortBy) ? dto.sortBy : 'created_at';
    qb.orderBy(`p.${sortColumn}`, dto.sortOrder ?? 'DESC');

    return qb;
  }

  /**
   * `categoryId` bilan filtrlashda ichki kategoriyalar ham hisobga olinadi
   * (brief D) — bola kategoriyalarni BFS orqali yig'ib chiqadi.
   */
  private async collectCategoryIds(rootId: number): Promise<number[]> {
    const ids = [rootId];
    let frontier = [rootId];
    while (frontier.length > 0) {
      const children = await this.categoryRepo.find({ where: { parent_id: In(frontier) } });
      const childIds = children.map((child) => child.id).filter((childId) => !ids.includes(childId));
      if (childIds.length === 0) break;
      ids.push(...childIds);
      frontier = childIds;
    }
    return ids;
  }

  private async attachStockInfo(products: Product[]): Promise<ProductListItem[]> {
    if (products.length === 0) return [];

    const ids = products.map((product) => product.id);
    const stockRows = await this.stockRepo.find({ where: { product_id: In(ids) } });

    const quantitiesByProduct = new Map<number, number[]>();
    for (const row of stockRows) {
      const list = quantitiesByProduct.get(row.product_id) ?? [];
      list.push(row.quantity);
      quantitiesByProduct.set(row.product_id, list);
    }

    return products.map((product) => this.mapToListItem(product, quantitiesByProduct.get(product.id) ?? []));
  }

  private mapToListItem(product: Product, quantities: number[]): ProductListItem {
    return {
      id: product.id,
      sku: product.sku,
      name: product.name,
      category: product.category ? { id: product.category.id, name: product.category.name } : null,
      unit: product.unit
        ? { id: product.unit.id, name: product.unit.name, short_name: product.unit.short_name }
        : null,
      supplier: product.supplier ? { id: product.supplier.id, name: product.supplier.name } : null,
      purchase_price: product.purchase_price,
      sale_price: product.sale_price,
      min_stock: product.min_stock,
      description: product.description,
      image_url: product.image_url,
      is_active: product.is_active,
      created_at: product.created_at,
      updated_at: product.updated_at,
      total_stock: quantities.reduce((sum, quantity) => sum + quantity, 0),
      stock_level: productStockLevel(quantities, product.min_stock),
    };
  }

  /**
   * `stock_level` baza darajasida filtrlab bo'lmaydi (har bir mahsulot
   * uchun bir nechta ombor qatori yig'indisidan hisoblanadi), shuning
   * uchun filtr va sahifalash xotirada amalga oshiriladi.
   */
  private paginateInMemory<T>(rows: T[], dto: PaginationDto): { data: T[]; meta: ReturnType<typeof paginated>['meta'] } {
    const total = rows.length;
    const page = dto.page ?? 1;
    const limit = dto.limit ?? 20;
    const start = (page - 1) * limit;
    return paginated(rows.slice(start, start + limit), total, dto);
  }
}
