import {
  Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, OneToMany,
  PrimaryGeneratedColumn, UpdateDateColumn,
} from 'typeorm';
import { OrderStatus, PaymentStatus } from './enums.js';
import { Customer } from './customer.entity.js';
import { User } from './user.entity.js';
import { Warehouse } from './warehouse.entity.js';
import { numericTransformer } from './numeric.transformer.js';
import type { OrderItem } from './order-item.entity.js';
import type { Payment } from './payment.entity.js';

/** Brief 4.10 — sotuvlar */
@Entity('orders')
export class Order {
  @PrimaryGeneratedColumn()
  id: number;

  /** Format: `SOT-2026-000001` */
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 24, unique: true })
  order_number: string;

  @Column({ type: 'int' })
  customer_id: number;

  /** Mijozning sotuvlari bo'lsa — o'chirishga ruxsat yo'q (brief 5.9) */
  @ManyToOne(() => Customer, (customer) => customer.orders, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'customer_id' })
  customer: Customer;

  @Column({ type: 'int' })
  warehouse_id: number;

  @ManyToOne(() => Warehouse, (warehouse) => warehouse.orders, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'warehouse_id' })
  warehouse: Warehouse;

  /** Sotuvni rasmiylashtirgan xodim */
  @Column({ type: 'int' })
  user_id: number;

  @ManyToOne(() => User, (user) => user.orders, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Index()
  @Column({ type: 'enum', enum: OrderStatus, default: OrderStatus.YANGI })
  status: OrderStatus;

  @Index()
  @Column({ type: 'enum', enum: PaymentStatus, default: PaymentStatus.TOLANMAGAN })
  payment_status: PaymentStatus;

  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0, transformer: numericTransformer })
  subtotal: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0, transformer: numericTransformer })
  discount: number;

  /** `total_amount = subtotal − discount` (brief 5.4) */
  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0, transformer: numericTransformer })
  total_amount: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0, transformer: numericTransformer })
  paid_amount: number;

  @Column({ type: 'text', nullable: true })
  note: string | null;

  @Index()
  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;

  /** Sotuv o'chirilsa tarkibi ham o'chadi — ular mustaqil ma'noga ega emas */
  @OneToMany('OrderItem', 'order', { cascade: true })
  items: OrderItem[];

  @OneToMany('Payment', 'order', { cascade: true })
  payments: Payment[];
}
