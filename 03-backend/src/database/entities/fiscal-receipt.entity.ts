import {
  Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, UpdateDateColumn,
} from 'typeorm';
import { Order } from './order.entity.js';
import { FiscalReceiptType, FiscalStatus } from './enums.js';
import { numericTransformer } from './numeric.transformer.js';
import { Store } from './store.entity.js';

/**
 * POS-05 (ACCEPTANCE.md, E-bo'lim) — fiskal (onlayn-NKM) urinishlari
 * tarixi. Har bir urinish (muvaffaqiyatli yoki muvaffaqiyatsiz) ALOHIDA
 * qator sifatida saqlanadi — shuning uchun `order_id` UNIQUE EMAS: qayta
 * urinish (`FiscalService.retry`) yangi qator qo'shadi, eski urinishlar
 * tarix sifatida qoladi. Sotuvning JORIY holati `orders.fiscal_status`da
 * (eng so'nggi urinish natijasi bilan sinxron).
 *
 * MT-01 (A.1 band 22) — `store_id` to'g'ridan-to'g'ri: mustaqil `GET
 * /fiscal/offline-warnings` ro'yxati bor, fon-job (`fiscal-retry.ts`) ham
 * do'kon bo'yicha ishlaydi.
 */
@Entity('fiscal_receipts')
export class FiscalReceipt {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ type: 'int' })
  store_id: number;

  @ManyToOne(() => Store, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'store_id' })
  store: Store;

  @Index()
  @Column({ type: 'int' })
  order_id: number;

  @ManyToOne(() => Order, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'order_id' })
  order: Order;

  @Column({ type: 'varchar', length: 20 })
  status: FiscalStatus;

  /** ADR-14 — `SALE` or `REFUND` (a cancelled, already fiscalized sale). */
  @Column({ type: 'varchar', length: 10, default: FiscalReceiptType.SALE })
  receipt_type: FiscalReceiptType;

  /** ADR-14 — for `REFUND`: the successful `SALE` receipt being reversed; `null` for `SALE`. */
  @Index()
  @Column({ type: 'int', nullable: true })
  refund_of_receipt_id: number | null;

  /** Fiskal belgi (FB/FM) — faqat `MUVAFFAQIYATLI` holatda bor. */
  @Column({ type: 'varchar', length: 100, nullable: true })
  fiscal_sign: string | null;

  /** OFD serveridagi elektron chek nusxasiga havola (30x30mm QR manbai). */
  @Column({ type: 'varchar', length: 500, nullable: true })
  qr_url: string | null;

  @Column({ type: 'varchar', length: 60, nullable: true })
  receipt_number: string | null;

  /** `XATOLIK`/`KUTILMOQDA` holatda — operator nima deb rad etgani yoki tarmoq xatosi. */
  @Column({ type: 'text', nullable: true })
  error_message: string | null;

  /** Shu urinishgacha necha marta qayta urinilgani (ichki retry + qo'lda qayta urinish). */
  @Column({ type: 'int', default: 0 })
  attempt_count: number;

  /** QQS bilan jami summa — fiskal operatorga yuborilgan summa (audit uchun snapshot). */
  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0, transformer: numericTransformer })
  total_amount: number;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
