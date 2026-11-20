import {
  Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn,
} from 'typeorm';
import { SupplyStatus } from './enums.js';
import { Supplier } from './supplier.entity.js';
import { Warehouse } from './warehouse.entity.js';
import { User } from './user.entity.js';
import type { SupplyItem } from './supply-item.entity.js';
import { numericTransformer } from './numeric.transformer.js';
import { Store } from './store.entity.js';

/**
 * RET-05 — ta'minotchidan kelgan faktura (nakladnoy).
 *
 * Tasdiqlangandan so'ng (yaratilish paytining o'zida — `SuppliesService.create`)
 * har bir qatori uchun `stock_movements`ga `KIRIM` (`reference_type='SUPPLY'`)
 * yoziladi. Faktura HECH QACHON o'chirilmaydi — faqat `status` o'zgaradi
 * (ACCEPTANCE.md RET-05, "chekka holatlar").
 *
 * MT-01 (A.1 band 17) — `store_id` to'g'ridan-to'g'ri.
 */
@Entity('supplies')
@Check('"total_amount" >= 0')
@Check('"paid_amount" >= 0')
export class Supply {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ type: 'int' })
  store_id: number;

  @ManyToOne(() => Store, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'store_id' })
  store: Store;

  @Column({ type: 'int' })
  supplier_id: number;

  @ManyToOne(() => Supplier, (supplier) => supplier.supplies, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'supplier_id' })
  supplier: Supplier;

  @Column({ type: 'int' })
  warehouse_id: number;

  @ManyToOne(() => Warehouse, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'warehouse_id' })
  warehouse: Warehouse;

  @Column({ type: 'varchar', length: 60 })
  invoice_number: string;

  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0, transformer: numericTransformer })
  total_amount: number;

  /** FIFO to'lov taqsimoti orqali yangilanadi (`SuppliersService.recordPayment`). */
  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0, transformer: numericTransformer })
  paid_amount: number;

  @Index()
  @Column({ type: 'enum', enum: SupplyStatus, default: SupplyStatus.OCHIQ })
  status: SupplyStatus;

  @Column({ type: 'text', nullable: true })
  note: string | null;

  @Column({ type: 'int' })
  created_by: number;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'created_by' })
  created_by_user: User;

  @Index()
  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @OneToMany('SupplyItem', 'supply')
  items: SupplyItem[];
}
