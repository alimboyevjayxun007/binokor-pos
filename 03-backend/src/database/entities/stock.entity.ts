import {
  Check, Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique, UpdateDateColumn,
} from 'typeorm';
import { Product } from './product.entity.js';
import { Warehouse } from './warehouse.entity.js';
import { numericTransformer } from './numeric.transformer.js';

/**
 * Brief 4.7 — ombor qoldiqlari.
 *
 * `products` va `warehouses` orasidagi M:N bog'lanishning ko'prigi.
 * `UNIQUE (product_id, warehouse_id)` — bitta mahsulot bitta omborda faqat
 * bitta qatorga ega bo'lishi kerak, aks holda qoldiq ikkiga bo'linib ketadi.
 */
@Entity('stock')
@Unique('uq_stock_product_warehouse', ['product_id', 'warehouse_id'])
@Check('"quantity" >= 0')
export class Stock {
  @PrimaryGeneratedColumn()
  id: number;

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
