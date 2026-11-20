import {
  Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, OneToMany,
  PrimaryGeneratedColumn, Unique, UpdateDateColumn,
} from 'typeorm';
import { Category } from './category.entity.js';
import { Supplier } from './supplier.entity.js';
import { Unit } from './unit.entity.js';
import { numericTransformer } from './numeric.transformer.js';
import type { OrderItem } from './order-item.entity.js';
import type { Stock } from './stock.entity.js';
import type { StockMovement } from './stock-movement.entity.js';
import type { UnitConversion } from './unit-conversion.entity.js';
import type { ProductPrice } from './product-price.entity.js';
import { Store } from './store.entity.js';

/**
 * Brief 4.6 — mahsulotlar (qurilish materiallari).
 *
 * MT-01 (ACCEPTANCE-2.md, A.1 band 6) — `store_id` to'g'ridan-to'g'ri:
 * `purchase_price`/`sale_price` eng muhim tijoriy sir (SEC-02), do'konlar
 * orasida sizish eng og'ir stsenariy.
 */
@Entity('products')
@Check('"sale_price" >= 0 AND "purchase_price" >= 0')
@Unique('uq_products_store_sku', ['store_id', 'sku'])
export class Product {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ type: 'int' })
  store_id: number;

  @ManyToOne(() => Store, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'store_id' })
  store: Store;

  @Column({ type: 'varchar', length: 40 })
  sku: string;

  /**
   * POS-01 (ACCEPTANCE.md, E-bo'lim) — termal/lazer skanerdan o'qiladigan
   * shtrix-kod (EAN-8/EAN-13/UPC va h.k.). `sku` dan FARQLI — `sku` ichki
   * (BINOKOR) kodlash, `barcode` esa tashqi, ishlab chiqaruvchi bosgan kod
   * (ba'zi mahsulotda umuman yo'q — shuning uchun `nullable`). Tez qidiruv
   * uchun `21-barcode.sql` qisman UNIQUE indeks qo'yadi (faqat `NULL` EMAS
   * qiymatlar uchun — bir nechta mahsulot shtrix-kodsiz qolishi mumkin).
   */
  @Column({ type: 'varchar', length: 64, nullable: true })
  barcode: string | null;

  @Index()
  @Column({ type: 'varchar', length: 180 })
  name: string;

  @Column({ type: 'int' })
  category_id: number;

  /** Kategoriyada mahsulot bo'lsa — o'chirishga ruxsat berilmaydi (brief 5.9) */
  @ManyToOne(() => Category, (category) => category.products, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'category_id' })
  category: Category;

  @Column({ type: 'int' })
  unit_id: number;

  @ManyToOne(() => Unit, (unit) => unit.products, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'unit_id' })
  unit: Unit;

  /**
   * RET-01 — qoldiq (`stock.quantity`) saqlanadigan BAZAVIY birlik.
   * Mavjud mahsulotlarda `unit_id`dan backfill qilingan (`10-unit-conversions.sql`),
   * shuning uchun `unit_conversions`da qatori yo'q mahsulot (g'isht) uchun
   * `base_unit_id === unit_id` va tizim HOZIRGIDEK bitta birlik bilan ishlaydi.
   */
  @Column({ type: 'int' })
  base_unit_id: number;

  @ManyToOne(() => Unit, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'base_unit_id' })
  base_unit: Unit;

  /** RET-01 — bazaviy birlikdan farqli qo'shimcha sotuv birliklari (masalan "qop"). */
  @OneToMany('UnitConversion', 'product')
  unit_conversions: UnitConversion[];

  /** RET-02 — mijoz narx toifasi bo'yicha narx (yozuv yo'q bo'lsa `sale_price` fallback). */
  @OneToMany('ProductPrice', 'product')
  prices: ProductPrice[];

  @Column({ type: 'int', nullable: true })
  supplier_id: number | null;

  @ManyToOne(() => Supplier, (supplier) => supplier.products, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'supplier_id' })
  supplier: Supplier | null;

  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0, transformer: numericTransformer })
  purchase_price: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0, transformer: numericTransformer })
  sale_price: number;

  /** Kritik qoldiq chegarasi — BITTA ombor uchun (brief 5.7) */
  @Column({ type: 'numeric', precision: 14, scale: 3, default: 0, transformer: numericTransformer })
  min_stock: number;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  image_url: string | null;

  @Column({ type: 'boolean', default: true })
  is_active: boolean;

  /**
   * POS-04 (ACCEPTANCE.md, E-bo'lim) — O'zbekiston MXIK/IKPU kodi (17
   * raqam). Majburiy EMAS — seed'da hali yo'q, qo'lda to'ldiriladi
   * (`products.controller.ts` validatsiyasi: bo'sh bo'lsa muammo yo'q,
   * berilsa aniq 17 raqam bo'lishi SHART). UI "to'ldirilmagan" belgi
   * ko'rsatadi (`ProductDetailPage.tsx`).
   */
  @Column({ type: 'varchar', length: 17, nullable: true })
  mxik_code: string | null;

  /** POS-04 — o'ram birligi kodi (ixtiyoriy, MXIK bilan birga fiskal chekda kerak). */
  @Column({ type: 'varchar', length: 10, nullable: true })
  package_code: string | null;

  /**
   * POS-04 — sotuv paytidagi QQS stavkasi (foiz). QATTIQ KODLANMAGAN:
   * standart qiymat `config/configuration.ts`dagi `tax.defaultVatPercent`
   * dan keladi (`ProductsService.create`), lekin har bir mahsulot bu
   * qiymatni OVERRIDE qilishi mumkin — stavka qonun bilan o'zgaradi
   * (hozir 12%), QQSsiz ("ozod") tovar uchun `0`.
   */
  @Column({ type: 'numeric', precision: 5, scale: 2, default: 12, transformer: numericTransformer })
  vat_percent: number;

  /**
   * POS-04 — `true` (standart, O'zbekiston chakana amaliyoti): `sale_price`
   * QQSni O'Z ICHIGA OLADI, QQS summasi narx ICHIDAN ajratiladi — mijoz
   * to'laydigan summa o'zgarmaydi. `false` — QQS narxga USTIDAN qo'shiladi
   * (`common/vat.util.ts` — `computeLineVat`).
   */
  @Column({ type: 'boolean', default: true })
  price_includes_vat: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;

  @OneToMany('Stock', 'product')
  stock: Stock[];

  @OneToMany('StockMovement', 'product')
  movements: StockMovement[];

  @OneToMany('OrderItem', 'product')
  order_items: OrderItem[];
}
