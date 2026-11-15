import {
  Check, Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn,
} from 'typeorm';
import { PaymentMethod, PaymentType } from './enums.js';
import { Order } from './order.entity.js';
import { User } from './user.entity.js';
import { numericTransformer } from './numeric.transformer.js';

/** Brief 4.12 — to'lovlar */
@Entity('payments')
@Check('"amount" > 0')
export class Payment {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  order_id: number;

  @ManyToOne(() => Order, (order) => order.payments, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'order_id' })
  order: Order;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericTransformer })
  amount: number;

  @Column({ type: 'enum', enum: PaymentMethod })
  method: PaymentMethod;

  @Column({ type: 'int' })
  user_id: number;

  @ManyToOne(() => User, (user) => user.payments, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @CreateDateColumn({ type: 'timestamptz' })
  paid_at: Date;

  @Column({ type: 'text', nullable: true })
  note: string | null;

  /**
   * RET-08 — `TOLOV` (standart) yoki `QAYTARISH` (sotuv bekor qilinganda
   * kassadan qaytarilgan pul). `amount` ikkisida ham MUSBAT — mavjud
   * `CHECK(amount>0)` buzilmaydi; `ReportsService` naqd oqimini
   * `SUM(CASE type='TOLOV' THEN amount ELSE -amount END)` bilan hisoblaydi.
   */
  @Column({ type: 'varchar', length: 12, default: PaymentType.TOLOV })
  type: PaymentType;
}
