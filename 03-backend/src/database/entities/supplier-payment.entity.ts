import {
  Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn,
} from 'typeorm';
import { Supplier } from './supplier.entity.js';
import { User } from './user.entity.js';
import { numericTransformer } from './numeric.transformer.js';

/**
 * RET-05 — ta'minotchiga qilingan to'lov.
 *
 * ACCEPTANCE.md sxemasi bo'yicha aniq `supply_id`ga BOG'LANMAGAN (umumiy
 * ta'minotchi balansiga qarshi) — `suppliers.debt = Σsupplies.total_amount −
 * Σsupplier_payments.amount` so'rov vaqtida hisoblanadi. Har bir faktura
 * (`Supply`) ning o'z `paid_amount`i esa FIFO taqsimoti bilan bookkeeping
 * uchun yuritiladi (`SuppliersService.recordPayment`).
 */
@Entity('supplier_payments')
@Check('"amount" > 0')
export class SupplierPayment {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ type: 'int' })
  supplier_id: number;

  @ManyToOne(() => Supplier, (supplier) => supplier.payments, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'supplier_id' })
  supplier: Supplier;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericTransformer })
  amount: number;

  @Column({ type: 'int' })
  user_id: number;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Index()
  @CreateDateColumn({ type: 'timestamptz' })
  paid_at: Date;

  @Column({ type: 'text', nullable: true })
  note: string | null;
}
