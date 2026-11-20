import {
  Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique, UpdateDateColumn,
} from 'typeorm';
import { Product } from './product.entity.js';
import { Warehouse } from './warehouse.entity.js';
import { numericTransformer } from './numeric.transformer.js';
import { Store } from './store.entity.js';

/**
 * Brief 4.7 — ombor qoldiqlari.
 *
 * `products` va `warehouses` orasidagi M:N bog'lanishning ko'prigi.
 * `UNIQUE (product_id, warehouse_id)` — bitta mahsulot bitta omborda faqat
 * bitta qatorga ega bo'lishi kerak, aks holda qoldiq ikkiga bo'linib ketadi.
 *
 * MT-01 (A.1 band 7) — `store_id` DENORMALLANGAN: `product_id`+`warehouse_id`
 * orqali bilvosita store'ga bog'langan bo'lsa ham, app-darajasidagi filtrni
 * JOIN'siz sodda qilish uchun to'g'ridan-to'g'ri ustun qo'shiladi.
 */
@Entity('stock')
@Unique('uq_stock_product_warehouse', ['product_id', 'warehouse_id'])
@Check('"quantity" >= 0')
export class Stock {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ type: 'int' })
  store_id: number;

  @ManyToOne(() => Store, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'store_id' })
  store: Store;

  @Column({ type: 'int' })
  product_id: number;

  @ManyToOne(() => Product, (product) => product.stock, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'product_id' })
  product: Product;

  @Column({ type: 'int' })
  warehouse_id: number;

  @ManyToOne(() => Warehouse, (warehouse) => warehouse.stock, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'warehouse_id' })
  warehouse: Warehouse;

  @Column({ type: 'numeric', precision: 14, scale: 3, default: 0, transformer: numericTransformer })
  quantity: number;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
