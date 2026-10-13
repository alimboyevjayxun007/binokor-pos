import {
  Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, OneToMany,
  PrimaryGeneratedColumn, UpdateDateColumn,
} from 'typeorm';
import { Category } from './category.entity.js';
import { Supplier } from './supplier.entity.js';
import { Unit } from './unit.entity.js';
import { numericTransformer } from './numeric.transformer.js';
import type { OrderItem } from './order-item.entity.js';
import type { Stock } from './stock.entity.js';
import type { StockMovement } from './stock-movement.entity.js';

/** Brief 4.6 — mahsulotlar (qurilish materiallari) */
@Entity('products')
@Check('"sale_price" >= 0 AND "purchase_price" >= 0')
export class Product {
  @PrimaryGeneratedColumn()
  id: number;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 40, unique: true })
  sku: string;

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
