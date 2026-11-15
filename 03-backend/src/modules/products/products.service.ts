import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository, type SelectQueryBuilder } from 'typeorm';
import {
  Category, OrderItem, PriceType, Product, ProductPrice, Stock, StockMovement, Supplier, Unit,
  UnitConversion, UserRole, Warehouse,
} from '../../database/entities/index.js';
import { canSeePurchasePrice, paginated, type AuthUser, type PaginationDto } from '../../common/index.js';
import type { CreateProductDto } from './dto/create-product.dto.js';
import type { UpdateProductDto } from './dto/update-product.dto.js';
import type { QueryProductDto } from './dto/query-product.dto.js';
import { productStockLevel, type StockLevel } from '../../common/index.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';

/** `sortBy` orqali qabul qilinadigan ustunlar — ixtiyoriy SQL in'ektsiyasining oldini oladi. */
const SORTABLE_COLUMNS = new Set(['id', 'name', 'sku', 'sale_price', 'purchase_price', 'created_at']);

/**
 * Har bir mahsulot uchun omborlar bo'yicha yig'indi va ENG KICHIK qoldiq.
 *
 * `MIN(quantity)` — bu "eng yomon ombor". Daraja funksiyasi qoldiqqa nisbatan
 * monoton (qoldiq qancha kam bo'lsa, daraja shuncha yomon), shuning uchun
 * eng yomon darajani topish uchun eng kichik qoldiqni olish kifoya. Aynan
 * shu tenglik hisoblashni SQL ga ko'chirish imkonini beradi.
 */
const STOCK_AGG_SQL = `
  SELECT product_id, SUM(quantity) AS total, MIN(quantity) AS worst
  FROM stock GROUP BY product_id
`;

/**
 * Qoldiq darajasi — `common/stock-level.util.ts` dagi qoidaning SQL varianti.
 * Ikkala joyda bir xil bo'lishi `stock-level.util.spec.ts` da tekshiriladi.
 */
const LEVEL_SQL = `CASE
  WHEN p.min_stock <= 0 THEN 'YETARLI'
  WHEN COALESCE(sa.worst, 0) <= p.min_stock THEN 'KRITIK'
  WHEN COALESCE(sa.worst, 0) <= p.min_stock * 1.25 THEN 'KAM'
  ELSE 'YETARLI'
END`;

const TOTAL_SQL = 'COALESCE(sa.total, 0)';

/** Bitta so'rovda olingan qatorlarni `product_id` bo'yicha guruhlaydi (N+1 oldini oladi). */
function groupByProductId<T extends { product_id: number }>(rows: T[]): Map<number, T[]> {
  const map = new Map<number, T[]>();
  for (const row of rows) {
    const list = map.get(row.product_id);
    if (list) list.push(row);
    else map.set(row.product_id, [row]);
  }
  return map;
}

export interface ProductListItem {
  id: number;
  sku: string;
  name: string;
  category: { id: number; name: string } | null;
  unit: { id: number; name: string; short_name: string } | null;
  supplier: { id: number; name: string } | null;
  /**
   * SEC-02 — faqat ADMIN/MENEJER uchun bor. OMBORCHI/SOTUVCHI uchun maydon
   * `null` qilib qo'yilmaydi, butunlay JAVOBDAN OLIB TASHLANADI
   * (`mapToListItem` dagi `delete`ga qarang).
   */
  purchase_price?: number;
  sale_price: number;
  min_stock: number;
  /** POS-04 — 17 raqamli MXIK/IKPU kodi. `null` — "to'ldirilmagan" (UI shunday ko'rsatadi). */
  mxik_code: string | null;
  package_code: string | null;
  /** POS-01 — tashqi shtrix-kod (EAN-8/13, UPC). `null` — hali kiritilmagan. */
  barcode: string | null;
  /** POS-04 — QQS stavkasi (%). Soliq rolidan qat'iy nazar hamma rolga ko'rinadi (PII emas). */
  vat_percent: number;
  price_includes_vat: boolean;
  description: string | null;
  image_url: string | null;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
  total_stock: number;
  stock_level: StockLevel;
  /**
   * DAT-04 — faqat `dto.warehouseId` berilganda bor (so'ralgan ombordagi
   * qoldiq). `undefined` — filtr berilmagan, `0` — filtr berilgan, lekin
   * shu omborda qoldiq yo'q (`stock` qatori yo'q ham shu holatga tushadi).
   */
  warehouse_stock?: number;
  /** RET-01 — qoldiq saqlanadigan bazaviy birlik (odatda `unit` bilan bir xil). */
  base_unit_id: number;
  /**
   * RET-01 — sotuvda tanlash mumkin bo'lgan BARCHA birliklar: bazaviy
   * birlik (`factor_to_base=1`, har doim birinchi) + `unit_conversions`.
   * Konvertatsiyasi yo'q mahsulotda (g'isht) faqat bitta element bo'ladi.
   */
  units: { id: number; name: string; short_name: string; factor_to_base: number }[];
  /**
   * RET-02 — narx toifasi bo'yicha narx (`CHAKANA`/`USTA`/`ULGURJI`).
   * Yozuvi yo'q toifa xaritada YO'Q (frontend/`resolveTierPrice` `sale_price`ga
   * fallback qiladi) — `undefined`/`null` bilan to'ldirilmaydi.
   */
  prices: Partial<Record<PriceType, number>>;
}

/** `getRawAndEntities()` qaytaradigan hisoblangan ustunlar. */
interface ComputedStockRaw {
  total_stock: string | number | null;
  stock_level: StockLevel;
  warehouse_stock: string | number | null;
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
    @InjectRepository(StockMovement) private readonly movementRepo: Repository<StockMovement>,
    @InjectRepository(UnitConversion) private readonly unitConversionRepo: Repository<UnitConversion>,
    @InjectRepository(ProductPrice) private readonly productPriceRepo: Repository<ProductPrice>,
    private readonly dataSource: DataSource,
    private readonly auditLogs: AuditLogsService,
    private readonly config: ConfigService,
  ) {}

  async findAll(dto: QueryProductDto, role: UserRole) {
    const qb = await this.buildBaseQuery(dto, role);

    if (dto.stockLevel) {
      qb.andWhere(`${LEVEL_SQL} = :stockLevel`, { stockLevel: dto.stockLevel });
    }

    // `getCount()` limit/offset ni e'tiborsiz qoldiradi — jami son to'g'ri chiqadi
    const total = await qb.getCount();
    qb.offset(dto.skip).limit(dto.limit ?? 20);

    return paginated(await this.fetchRows(qb, role, dto.warehouseId !== undefined), total, dto);
  }

  /** Kritik qoldiqdagi mahsulotlar — eng kritiklari (eng katta kamomad) birinchi. */
  async findLowStock(dto: PaginationDto, role: UserRole) {
    const qb = this.productRepo
      .createQueryBuilder('p')
      .leftJoinAndSelect('p.category', 'category')
      .leftJoinAndSelect('p.unit', 'unit')
      .leftJoinAndSelect('p.base_unit', 'base_unit')
      .leftJoinAndSelect('p.supplier', 'supplier')
      .leftJoin(`(${STOCK_AGG_SQL})`, 'sa', 'sa.product_id = p.id')
      .addSelect(TOTAL_SQL, 'total_stock')
      .addSelect(LEVEL_SQL, 'stock_level')
      .where('p.is_active = true')
      .andWhere(`${LEVEL_SQL} = 'KRITIK'`)
      // Kamomad (minimal − mavjud) qancha katta bo'lsa, shuncha yuqorida
      .orderBy(`p.min_stock - ${TOTAL_SQL}`, 'DESC');

    const total = await qb.getCount();
    qb.offset(dto.skip).limit(dto.limit ?? 20);

    return paginated(await this.fetchRows(qb, role), total, dto);
  }

  async findOne(id: number, role: UserRole): Promise<ProductListItem & { stock: StockBreakdownItem[] }> {
    const product = await this.productRepo.findOne({
      where: { id },
      relations: { category: true, unit: true, supplier: true, base_unit: true },
    });
    if (!product) throw new NotFoundException('Mahsulot topilmadi');

    const [stockRows, conversions, prices] = await Promise.all([
      this.stockRepo.find({ where: { product_id: id }, relations: { warehouse: true } }),
      this.unitConversionRepo.find({ where: { product_id: id }, relations: { unit: true } }),
      this.productPriceRepo.find({ where: { product_id: id } }),
    ]);

    // Bitta mahsulot uchun qoldiqlar baribir yuklanadi (omborlar kesimi
    // kerak), shuning uchun daraja shu yerda sof funksiya bilan hisoblanadi
    const quantities = stockRows.map((row) => row.quantity);
    const totalStock = quantities.reduce((sum, quantity) => sum + quantity, 0);

    return {
      ...this.mapToListItem(
        product, totalStock, productStockLevel(quantities, product.min_stock), role,
        undefined, conversions, prices,
      ),
      stock: stockRows.map((row) => ({
        warehouse_id: row.warehouse_id,
        warehouse_name: row.warehouse?.name ?? '',
        quantity: row.quantity,
      })),
    };
  }

  /**
   * POS-01 (ACCEPTANCE.md, E-bo'lim) — `GET /products/barcode/:code`.
   * Skaner tezligi uchun kerak: `21-barcode.sql` qisman UNIQUE indeksi
   * aynan shu qidiruvni tezlashtiradi (kassa navbatida sekundlar hisobga
   * olinadi). Javob shakli — ro'yxat qatori bilan BIR XIL (`ProductListItem`,
   * `buildBaseQuery`/`fetchRows` bilan BIR XIL qurilish bloklari) — kassa
   * sahifasi (NewOrderPage) ikki holatda (qidiruv/skaner) bir xil obyekt
   * bilan ishlaydi. `warehouseId` berilsa — tanlangan ombordagi qoldiq
   * (`warehouse_stock`) ham qo'shiladi, `GET /products?warehouseId=`
   * bilan AYNAN bir xil naqsh.
   */
  async findByBarcode(
    barcode: string,
    role: UserRole,
    warehouseId?: number,
  ): Promise<ProductListItem> {
    const qb = this.productRepo
      .createQueryBuilder('p')
      .leftJoinAndSelect('p.category', 'category')
      .leftJoinAndSelect('p.unit', 'unit')
      .leftJoinAndSelect('p.base_unit', 'base_unit')
      .leftJoinAndSelect('p.supplier', 'supplier')
      .leftJoin(`(${STOCK_AGG_SQL})`, 'sa', 'sa.product_id = p.id')
      .addSelect(TOTAL_SQL, 'total_stock')
      .addSelect(LEVEL_SQL, 'stock_level')
      .where('p.barcode = :barcode', { barcode });

    if (warehouseId !== undefined) {
      qb.leftJoin('p.stock', 'ws', 'ws.warehouse_id = :warehouseId', { warehouseId })
        .addSelect('COALESCE(ws.quantity, 0)', 'warehouse_stock');
    }

    const rows = await this.fetchRows(qb, role, warehouseId !== undefined);
    // ACCEPTANCE.md POS-01 — aniq xabar, generik "topilmadi" emas.
    if (rows.length === 0) throw new NotFoundException('Bu shtrix-kodli mahsulot topilmadi');
    return rows[0]!;
  }

  async create(dto: CreateProductDto): Promise<ProductListItem & { stock: StockBreakdownItem[] }> {
    const existing = await this.productRepo.findOne({ where: { sku: dto.sku } });
    if (existing) throw new ConflictException(`Bu SKU allaqachon mavjud: ${dto.sku}`);

    // POS-01 — "yumshoq" oldindan tekshiruv (aniq xabar); DB qisman UNIQUE
    // indeksi (`21-barcode.sql`) parallel so'rovlar uchun yakuniy himoya
    // (poyga holatida `http-exception.filter.ts` 23505ni 409ga aylantiradi).
    if (dto.barcode) {
      const existingBarcode = await this.productRepo.findOne({ where: { barcode: dto.barcode } });
      if (existingBarcode) throw new ConflictException(`Bu shtrix-kod allaqachon mavjud: ${dto.barcode}`);
    }

    const category = await this.categoryRepo.findOne({ where: { id: dto.category_id } });
    if (!category) throw new NotFoundException('Kategoriya topilmadi');

    const unit = await this.unitRepo.findOne({ where: { id: dto.unit_id } });
    if (!unit) throw new NotFoundException("O'lchov birligi topilmadi");

    if (dto.supplier_id !== undefined) {
      const supplier = await this.supplierRepo.findOne({ where: { id: dto.supplier_id } });
      if (!supplier) throw new NotFoundException('Yetkazib beruvchi topilmadi');
    }

    // RET-01 — berilmasa `unit_id` bilan bir xil (regress yo'q).
    const baseUnitId = dto.base_unit_id ?? dto.unit_id;
    if (baseUnitId !== dto.unit_id) {
      const baseUnit = await this.unitRepo.findOne({ where: { id: baseUnitId } });
      if (!baseUnit) throw new NotFoundException('Bazaviy birlik topilmadi');
    }
    await this.assertUnitConversionsValid(dto.unit_conversions, baseUnitId);

    const productId = await this.dataSource.transaction(async (manager) => {
      const product = manager.create(Product, {
        sku: dto.sku,
        name: dto.name,
        category_id: dto.category_id,
        unit_id: dto.unit_id,
        base_unit_id: baseUnitId,
        supplier_id: dto.supplier_id ?? null,
        purchase_price: dto.purchase_price,
        sale_price: dto.sale_price,
        min_stock: dto.min_stock,
        description: dto.description ?? null,
        is_active: dto.is_active ?? true,
        mxik_code: dto.mxik_code ?? null,
        package_code: dto.package_code ?? null,
        barcode: dto.barcode ?? null,
        // POS-04 — QATTIQ KODLANMAGAN standart: berilmasa, konfiguratsiyadan
        // keladi (`config/configuration.ts` -> `tax.defaultVatPercent`,
        // `.env` orqali `TAX_DEFAULT_VAT_PERCENT` bilan sozlanadi).
        vat_percent: dto.vat_percent ?? this.config.get<number>('tax.defaultVatPercent') ?? 12,
        price_includes_vat: dto.price_includes_vat ?? true,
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

      // RET-01 — qo'shimcha sotuv birliklari (masalan "qop").
      if (dto.unit_conversions && dto.unit_conversions.length > 0) {
        await manager.save(
          UnitConversion,
          dto.unit_conversions.map((c) =>
            manager.create(UnitConversion, {
              product_id: saved.id, unit_id: c.unit_id, factor_to_base: c.factor_to_base,
            }),
          ),
        );
      }

      // RET-02 — narx toifalari.
      if (dto.prices && dto.prices.length > 0) {
        await manager.save(
          ProductPrice,
          dto.prices.map((p) =>
            manager.create(ProductPrice, { product_id: saved.id, price_type: p.price_type, price: p.price }),
          ),
        );
      }

      return saved.id;
    });

    // ADMIN/MENEJER-only endpoint — narx hech qachon niqoblanmaydi.
    return this.findOne(productId, UserRole.ADMIN);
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
    // POS-04 — boshqa maydonlar bilan BIR XIL naqsh: `undefined` — o'zgarishsiz.
    if (dto.mxik_code !== undefined) product.mxik_code = dto.mxik_code;
    if (dto.package_code !== undefined) product.package_code = dto.package_code;
    // POS-01 — xuddi shunday: `undefined` o'zgarishsiz, lekin yangi qiymat
    // boshqa mahsulotda bo'lsa aniq 409 (sxemadagi UNIQUE indeksdan oldin).
    if (dto.barcode !== undefined && dto.barcode !== product.barcode) {
      if (dto.barcode) {
        const existingBarcode = await this.productRepo.findOne({ where: { barcode: dto.barcode } });
        if (existingBarcode && existingBarcode.id !== id) {
          throw new ConflictException(`Bu shtrix-kod allaqachon mavjud: ${dto.barcode}`);
        }
      }
      product.barcode = dto.barcode || null;
    }
    if (dto.vat_percent !== undefined) product.vat_percent = dto.vat_percent;
    if (dto.price_includes_vat !== undefined) product.price_includes_vat = dto.price_includes_vat;

    // RET-01 — bazaviy birlik o'zgarsa, mavjud `unit_conversions` ham shu
    // YANGI bazaga nisbatan tekshiriladi (eski koeffitsientlar eski bazaga
    // nisbatan yozilgan bo'lishi mumkin — admin javobgarligi, lekin kamida
    // "bazaviy birlikka konvertatsiya qatori yo'q" xatosi oldini oladi).
    const nextBaseUnitId = dto.base_unit_id ?? product.base_unit_id;
    if (dto.base_unit_id !== undefined && dto.base_unit_id !== product.base_unit_id) {
      const baseUnit = await this.unitRepo.findOne({ where: { id: dto.base_unit_id } });
      if (!baseUnit) throw new NotFoundException('Bazaviy birlik topilmadi');
      product.base_unit_id = dto.base_unit_id;
    }
    if (dto.unit_conversions !== undefined) {
      await this.assertUnitConversionsValid(dto.unit_conversions, nextBaseUnitId);
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.save(product);

      // RET-01 — to'liq ALMASHTIRISH (o'chir + qayta yoz): kassir uchun
      // "hozirgi to'liq ro'yxat shu" tushunarli, qisman qo'shish/o'chirish
      // UI'da qo'shimcha murakkablik qo'shardi. `undefined` — o'zgarmaydi.
      if (dto.unit_conversions !== undefined) {
        await manager.delete(UnitConversion, { product_id: id });
        if (dto.unit_conversions.length > 0) {
          await manager.save(
            UnitConversion,
            dto.unit_conversions.map((c) =>
              manager.create(UnitConversion, { product_id: id, unit_id: c.unit_id, factor_to_base: c.factor_to_base }),
            ),
          );
        }
      }

      // RET-02 — xuddi shunday, to'liq almashtirish.
      if (dto.prices !== undefined) {
        await manager.delete(ProductPrice, { product_id: id });
        if (dto.prices.length > 0) {
          await manager.save(
            ProductPrice,
            dto.prices.map((p) => manager.create(ProductPrice, { product_id: id, price_type: p.price_type, price: p.price })),
          );
        }
      }
    });

    // ADMIN/MENEJER-only endpoint — narx hech qachon niqoblanmaydi.
    return this.findOne(id, UserRole.ADMIN);
  }

  async remove(id: number): Promise<{ success: true; message: string }> {
    const product = await this.productRepo.findOne({ where: { id } });
    if (!product) throw new NotFoundException('Mahsulot topilmadi');

    const orderItemCount = await this.orderItemRepo.count({ where: { product_id: id } });
    if (orderItemCount > 0) {
      throw new ConflictException("Bu mahsulot sotuvlarda ishtirok etgan — o'chirish o'rniga nofaol qiling");
    }

    // DAT-05 — `stock_movements.product_id` FK `ON DELETE RESTRICT`: mahsulot
    // sotuvda ishtirok etmagan bo'lsa ham, dastlabki KIRIM/KORREKSIYA kabi
    // ombor harakatida qatnashgan bo'lishi mumkin. Oldindan tekshirilmasa,
    // bazadagi FK cheklovi 500 (Internal Server Error) bilan qulaydi —
    // o'rniga aniq o'zbekcha 409 qaytariladi.
    const movementCount = await this.movementRepo.count({ where: { product_id: id } });
    if (movementCount > 0) {
      throw new ConflictException("Bu mahsulot ombor harakatlari tarixida ishtirok etgan — o'chirish o'rniga nofaol qiling");
    }

    await this.productRepo.delete(id);
    return { success: true, message: "Mahsulot o'chirildi" };
  }

  private async buildBaseQuery(dto: QueryProductDto, role: UserRole) {
    const qb = this.productRepo
      .createQueryBuilder('p')
      .leftJoinAndSelect('p.category', 'category')
      .leftJoinAndSelect('p.unit', 'unit')
      // RET-01 — `base_unit_id` (yozishda yangi mahsulotga `unit_id`dan
      // FARQLI qilib berilishi mumkin, `create()`dagi tekshiruvga qarang)
      // `unit_id`dan boshqacha bo'lishi mumkin; `mapToListItem` `units[0]`
      // (bazaviy, factor=1) yozuvining NOMINI shu relatsiyadan oladi — aks
      // holda kassirga noto'g'ri birlik nomi ko'rsatilardi (id to'g'ri, nom
      // boshqa birlikdan).
      .leftJoinAndSelect('p.base_unit', 'base_unit')
      .leftJoinAndSelect('p.supplier', 'supplier')
      // Qoldiq yig'indisi va eng yomon ombor — SQL da hisoblanadi, shuning
      // uchun filtrlash ham, sahifalash ham bazada bajariladi
      .leftJoin(`(${STOCK_AGG_SQL})`, 'sa', 'sa.product_id = p.id')
      .addSelect(TOTAL_SQL, 'total_stock')
      .addSelect(LEVEL_SQL, 'stock_level');

    // DAT-04 — `warehouseId` berilsa, SHU OMBORDAGI qoldiq (`ws.quantity`)
    // qo'shimcha ustun sifatida qo'shiladi (`LEFT JOIN stock`, qator yo'q
    // bo'lsa `COALESCE(...,0)`). `p.stock` — bitta mahsulot/ombor juftligi
    // uchun BIR qator (`stock.UNIQUE(product_id, warehouse_id)`), shuning
    // uchun bu JOIN natijalar sonini ko'paytirmaydi.
    if (dto.warehouseId !== undefined) {
      qb.leftJoin('p.stock', 'ws', 'ws.warehouse_id = :warehouseId', { warehouseId: dto.warehouseId })
        .addSelect('COALESCE(ws.quantity, 0)', 'warehouse_stock');
    }

    if (dto.categoryId !== undefined) {
      const categoryIds = await this.collectCategoryIds(dto.categoryId);
      qb.andWhere('p.category_id IN (:...categoryIds)', { categoryIds });
    }
    if (dto.supplierId !== undefined) qb.andWhere('p.supplier_id = :supplierId', { supplierId: dto.supplierId });
    if (dto.isActive !== undefined) qb.andWhere('p.is_active = :isActive', { isActive: dto.isActive });
    if (dto.search) qb.andWhere('(p.name ILIKE :search OR p.sku ILIKE :search)', { search: `%${dto.search}%` });

    // Qo'shimcha (soha mutaxassisi auditi) — `purchase_price` bo'yicha
    // saralash FAQAT `canSeePurchasePrice(role)` bo'lganlarga ruxsat
    // etiladi: aniq qiymat javobdan olib tashlansa ham, OMBORCHI/SOTUVCHI
    // saralash TARTIBI orqali nisbiy tannarx tartibini xulosa qilib olishi
    // mumkin edi. Ruxsatsiz holatda standart ustunga qaytiladi (400 emas —
    // mavjud `SORTABLE_COLUMNS` tekshiruvi bilan BIR XIL uslub).
    const sortByAllowed = dto.sortBy === 'purchase_price' ? canSeePurchasePrice(role) : true;
    const sortColumn = dto.sortBy && sortByAllowed && SORTABLE_COLUMNS.has(dto.sortBy) ? dto.sortBy : 'created_at';
    qb.orderBy(`p.${sortColumn}`, dto.sortOrder ?? 'DESC');

    return qb;
  }

  /**
   * `categoryId` bilan filtrlashda ichki kategoriyalar ham hisobga olinadi
   * (brief D) — bola kategoriyalarni BFS orqali yig'ib chiqadi.
   */
  /**
   * RET-01 — `unit_conversions` kiritishda ikki narsa tekshiriladi:
   * (1) bazaviy birlikning o'zi ro'yxatda qaytarilmagan (`factor=1` baribir
   * qabul qilinadi, qo'shimcha qator keraksiz chalkashlik keltiradi),
   * (2) har bir ko'rsatilgan `unit_id` haqiqatan `units` jadvalida mavjud.
   */
  private async assertUnitConversionsValid(
    conversions: { unit_id: number; factor_to_base: number }[] | undefined,
    baseUnitId: number,
  ): Promise<void> {
    if (!conversions || conversions.length === 0) return;

    const selfReference = conversions.find((c) => c.unit_id === baseUnitId);
    if (selfReference) {
      throw new BadRequestException(
        "Bazaviy birlikning o'zi uchun unit_conversions qatori kerak emas (factor=1 avtomatik qabul qilinadi)",
      );
    }

    const unitIds = conversions.map((c) => c.unit_id);
    const foundUnits = await this.unitRepo.find({ where: { id: In(unitIds) } });
    if (foundUnits.length !== new Set(unitIds).size) {
      throw new NotFoundException("unit_conversions ichida mavjud bo'lmagan o'lchov birligi ko'rsatilgan");
    }
  }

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

  /**
   * So'rovni bajaradi va entity + SQL da hisoblangan ustunlarni birlashtiradi.
   *
   * `getRawAndEntities()` ikkalasini bir vaqtda qaytaradi: `entities[i]` va
   * `raw[i]` bir xil qatorga tegishli (to'plamli JOIN yo'q, hammasi many-to-one).
   */
  private async fetchRows(
    qb: SelectQueryBuilder<Product>,
    role: UserRole,
    hasWarehouseFilter = false,
  ): Promise<ProductListItem[]> {
    const { entities, raw } = await qb.getRawAndEntities<ComputedStockRaw>();

    // RET-01/RET-02 — bitta-bitta so'rov (N+1) o'rniga BATCH: ro'yxatdagi
    // barcha mahsulot ID'lari uchun konvertatsiya/narxlar bitta so'rovda
    // olinadi, so'ng xaritaga guruhlanadi.
    const productIds = entities.map((p) => p.id);
    const [allConversions, allPrices] = productIds.length > 0
      ? await Promise.all([
          this.unitConversionRepo.find({ where: { product_id: In(productIds) }, relations: { unit: true } }),
          this.productPriceRepo.find({ where: { product_id: In(productIds) } }),
        ])
      : [[], []];
    const conversionsByProduct = groupByProductId(allConversions);
    const pricesByProduct = groupByProductId(allPrices);

    return entities.map((product, index) =>
      this.mapToListItem(
        product,
        Number(raw[index]?.total_stock ?? 0),
        raw[index]?.stock_level ?? 'KRITIK',
        role,
        // DAT-04 — faqat `warehouseId` filtri berilganda qo'shiladi (chekka
        // holat: `stock` qatori yo'q bo'lsa ham `COALESCE` tufayli `0`, hech
        // qachon `undefined`/`NULL` emas).
        hasWarehouseFilter ? Number(raw[index]?.warehouse_stock ?? 0) : undefined,
        conversionsByProduct.get(product.id) ?? [],
        pricesByProduct.get(product.id) ?? [],
      ),
    );
  }

  /**
   * SEC-02 — `role` ADMIN/MENEJER bo'lmasa, `purchase_price` javobdan
   * BUTUNLAY olib tashlanadi (`delete`, `null` emas).
   */
  private mapToListItem(
    product: Product,
    totalStock: number,
    level: StockLevel,
    role: UserRole,
    warehouseStock?: number,
    conversions: UnitConversion[] = [],
    prices: ProductPrice[] = [],
  ): ProductListItem {
    // RET-01 — bazaviy birlik HAR DOIM birinchi (factor=1), so'ng
    // qo'shimcha birliklar. NOM `product.base_unit`dan olinadi, `product.unit`
    // DAN EMAS — `create()` `base_unit_id`ni `unit_id`dan FARQLI qilib
    // qabul qiladi (ikkisi mustaqil maydon), shuning uchun `product.unit`
    // ishlatilsa, bazaviy birlik yozuvining ID'si to'g'ri bo'lib, NOMI
    // boshqa birlikka tegishli bo'lib qolardi — kassirga noto'g'ri birlik
    // nomi ko'rsatilardi (RET-01ning aynan oldini olishi kerak bo'lgan
    // chalkashlik turi). `product.unit` fallback faqat `base_unit`
    // relatsiyasi yuklanmagan eski chaqiruvlar uchun qoldirilgan.
    const units = [
      {
        id: product.base_unit_id,
        name: product.base_unit?.name ?? product.unit?.name ?? '',
        short_name: product.base_unit?.short_name ?? product.unit?.short_name ?? '',
        factor_to_base: 1,
      },
      ...conversions.map((c) => ({
        id: c.unit_id, name: c.unit?.name ?? '', short_name: c.unit?.short_name ?? '', factor_to_base: c.factor_to_base,
      })),
    ];
    const priceMap: Partial<Record<PriceType, number>> = {};
    for (const p of prices) priceMap[p.price_type] = p.price;

    const item: ProductListItem = {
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
      mxik_code: product.mxik_code,
      package_code: product.package_code,
      barcode: product.barcode,
      vat_percent: product.vat_percent,
      price_includes_vat: product.price_includes_vat,
      description: product.description,
      image_url: product.image_url,
      is_active: product.is_active,
      created_at: product.created_at,
      updated_at: product.updated_at,
      total_stock: totalStock,
      stock_level: level,
      base_unit_id: product.base_unit_id,
      units,
      prices: priceMap,
    };
    if (warehouseStock !== undefined) item.warehouse_stock = warehouseStock;
    if (!canSeePurchasePrice(role)) delete item.purchase_price;
    return item;
  }

  /**
   * NACHALNIK KO'RIGI (D1/D2 kesishmasi) — DAT-02 (COGS snapshot) ning butun
   * ma'nosi `order_items.purchase_price` sotuv paytidagi `products.purchase_price`ni
   * MUHRLASHdir. Lekin RET-05 (`supplies`) tasdiqlanganda `products.purchase_price`
   * HECH QACHON yangilanmasdi — zavod narxi oshib yangi partiya kelsa ham,
   * keyingi sotuvlar ESKI tannarxda COGS/foyda hisoblanardi.
   *
   * Yechim — ta'minot kelganda **o'rtacha og'irlikli tannarx** (qurilish
   * mollari savdosida standart, chunki turli partiyalar bir xil omborda
   * aralashib ketadi, "oxirgi kelgan narx" fizik jihatdan noto'g'ri bo'lardi):
   *
   *   yangi_narx = (mavjud_qoldiq × eski_narx + kelgan_miqdor × kelgan_narx)
   *                / (mavjud_qoldiq + kelgan_miqdor)
   *
   * `mavjud_qoldiq` — BARCHA omborlar bo'yicha yig'indi (`purchase_price`
   * BITTA, omborga bog'liq emas). Qoldiq 0 bo'lsa (yangi/tugagan mahsulot)
   * — oddiygina kelgan narxga teng (formula bo'linishga tortilmaydi).
   *
   * Mahsulot qatori `pessimistic_write` bilan qulflanadi — shu sessiyada
   * `Stock`/`Customer`/`Order` uchun qo'llangan poyga-holati yechimi bilan
   * BIR XIL naqsh (bir xil mahsulotga ikki faktura parallel kelsa, ikkinchisi
   * ALLAQACHON yangilangan narxni ko'radi).
   *
   * Chaqiruvchi (`SuppliesService.create()`) o'ziga tegishli `Stock`
   * qatorini hali YANGILAMAGAN bo'lishi kerak — `existingQuantity` aynan
   * "shu partiyadan oldingi" qoldiqni bildiradi. Narx o'zgarmasa (masalan
   * kelgan narx eski narxga teng) audit yozuvi YARATILMAYDI — keraksiz
   * shovqin oldini olinadi.
   */
  async applyIncomingSupply(
    manager: EntityManager,
    productId: number,
    incomingQuantity: number,
    incomingPrice: number,
    actor: AuthUser,
  ): Promise<void> {
    const product = await manager
      .getRepository(Product)
      .createQueryBuilder('p')
      .setLock('pessimistic_write')
      .where('p.id = :id', { id: productId })
      .getOne();
    if (!product) return; // chaqiruvchi allaqachon mavjudligini tekshirgan

    const existingRow = await manager
      .getRepository(Stock)
      .createQueryBuilder('s')
      .select('COALESCE(SUM(s.quantity), 0)', 'total')
      .where('s.product_id = :id', { id: productId })
      .getRawOne<{ total: string }>();
    const existingQuantity = Number(existingRow?.total ?? 0);

    const oldPrice = Number(product.purchase_price);
    const newPrice = existingQuantity > 0
      ? Math.round(
          ((existingQuantity * oldPrice + incomingQuantity * incomingPrice) / (existingQuantity + incomingQuantity))
          * 100,
        ) / 100
      : Math.round(incomingPrice * 100) / 100;

    if (newPrice === oldPrice) return;

    product.purchase_price = newPrice;
    await manager.save(product);

    // SYS-02 — generic `AuditInterceptor` bu o'zgarishni KO'RMAYDI, chunki
    // HTTP so'rovi `/supplies` ga kelgan, `products` ga emas — shuning uchun
    // `CustomersService.anonymize()` dagi kabi ANIQ yozuv qo'lda yaratiladi.
    await this.auditLogs.record({
      user_id: actor.id,
      user_role: actor.role,
      // `audit_logs.action` VARCHAR(30) — qisqa, lekin aniq nom.
      action: 'PURCHASE_PRICE_UPDATED',
      entity: 'products',
      entity_id: String(productId),
      method: 'POST',
      path: '/supplies',
      status_code: 201,
      ip_address: null,
      user_agent: null,
      summary: `Ta'minot kelgani uchun o'rtacha og'irlikli tannarx qayta hisoblandi: ${oldPrice} -> ${newPrice}`,
      old_value: { purchase_price: oldPrice },
      new_value: { purchase_price: newPrice },
    });
  }
}
