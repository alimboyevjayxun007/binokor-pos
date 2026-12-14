import {
  Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, OneToMany,
  PrimaryGeneratedColumn, Unique, UpdateDateColumn,
} from 'typeorm';
import { DeliveryStatus, FiscalStatus, OrderStatus, PaymentStatus } from './enums.js';
import { Customer } from './customer.entity.js';
import { User } from './user.entity.js';
import { Warehouse } from './warehouse.entity.js';
import { numericTransformer } from './numeric.transformer.js';
import type { OrderItem } from './order-item.entity.js';
import type { Payment } from './payment.entity.js';
import type { CashRegister } from './cash-register.entity.js';
import { Store } from './store.entity.js';

/**
 * Brief 4.10 — sotuvlar.
 *
 * MT-01 (A.1 band 10) — `store_id` to'g'ridan-to'g'ri. `order_number`ning
 * GLOBAL UNIQUE cheklovi ACCEPTANCE-2.md A.3dagi ziddiyat sababli
 * `UNIQUE(store_id, order_number)`ga ALMASHTIRILGAN — ikki do'kon mustaqil
 * ravishda bir xil "SOT-2026-000001" ishlab chiqarishi mumkin (hisoblagich
 * endi `(store_id, year)` bo'yicha, `order-number-counter`ga qarang).
 */
@Entity('orders')
@Unique('uq_orders_store_order_number', ['store_id', 'order_number'])
export class Order {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ type: 'int' })
  store_id: number;

  @ManyToOne(() => Store, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'store_id' })
  store: Store;

  /** Format: `SOT-2026-000001` — do'kon doirasida noyob (global emas). */
  @Column({ type: 'varchar', length: 24 })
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

  /**
   * RET-03 — nasiya to'lov muddati (`created_at + customer.default_payment_days`),
   * faqat TO'LIQ to'lanmagan sotuvda (`OrdersService.create`). To'liq
   * to'langan sotuvda `NULL` — qarz yo'q, muddat ma'nosiz.
   */
  @Column({ type: 'timestamptz', nullable: true })
  due_date: Date | null;

  /**
   * D3 — RET-06 (ACCEPTANCE.md, "omborchi-yetkazish ziddiyati"): tovarni
   * aynan OMBORCHI/haydovchi yetkazadi, shuning uchun unga manzil kerak —
   * lekin FAQAT shu buyurtma unga tayinlangan bo'lsa (`OrdersService`dagi
   * kontekstli PII istisnosiga qarang). `orders.status` bilan
   * ARALASHTIRILMAYDI — mustaqil maydon.
   */
  @Column({ type: 'int', nullable: true })
  delivery_user_id: number | null;

  @ManyToOne(() => User, { onDelete: 'RESTRICT', nullable: true })
  @JoinColumn({ name: 'delivery_user_id' })
  delivery_user: User | null;

  @Index()
  @Column({ type: 'enum', enum: DeliveryStatus, default: DeliveryStatus.TAYINLANMAGAN })
  delivery_status: DeliveryStatus;

  @Column({ type: 'timestamptz', nullable: true })
  delivery_assigned_at: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  delivery_completed_at: Date | null;

  /**
   * POS-04 — shu sotuvdagi BARCHA qatorlarning `order_items.vat_amount`
   * yig'indisi (snapshot, `OrdersService.create`da hisoblanadi). Alohida
   * ustun sifatida saqlanadi — soliq hisoboti (`ReportsService.sales`)
   * har safar `order_items`ni qayta yig'ib yurmaydi.
   */
  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0, transformer: numericTransformer })
  vat_total: number;

  /**
   * POS-05 — fiskal (onlayn-NKM) holati. Standart `SOZLANMAGAN` — operator
   * ulanmagan (`NullFiscalAdapter`). `FiscalService.handleNewOrder()`
   * sotuv yaratilgandan KEYIN (tranzaksiyadan tashqarida) yangilaydi;
   * qayta urinish tarixi `fiscal_receipts` jadvalida.
   */
  @Index()
  @Column({ type: 'varchar', length: 20, default: FiscalStatus.SOZLANMAGAN })
  fiscal_status: FiscalStatus;

  /**
   * E1 — `fiscal:retry` fon-job skripti (`src/database/fiscal-retry.ts`)
   * har safar ushbu sotuvni qayta urinishda oshiradi. Ichki (sinxron, sotuv
   * yaratilgandagi) ≤3 urinish bilan ARALASHTIRILMAYDI — faqat fon-job
   * hisoblaydi, chegaradan (`FISCAL_MAX_BACKGROUND_RETRIES`) oshsa
   * `fiscal_status` `URINISH_TUGADI`ga o'tadi.
   */
  @Column({ type: 'int', default: 0 })
  fiscal_retry_count: number;

  @Column({ type: 'timestamptz', nullable: true })
  fiscal_last_retry_at: Date | null;

  /**
   * ADR-14 — the register the sale was rung up on: the creating seller's OWN
   * open shift in this warehouse, when that shift has a register
   * (`OrdersService.create`). Never taken from client input; `null` otherwise.
   */
  @Index()
  @Column({ type: 'int', nullable: true })
  cash_register_id: number | null;

  @ManyToOne('CashRegister', { onDelete: 'RESTRICT', nullable: true })
  @JoinColumn({ name: 'cash_register_id' })
  cash_register: CashRegister | null;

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
