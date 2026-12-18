import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Store } from './store.entity.js';
import { Tariff } from './tariff.entity.js';
import { numericTransformer } from './numeric.transformer.js';

export const INVOICE_STATUSES = ['PENDING', 'PAID', 'CANCELLED'] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

/** ADR-16 — a subscription invoice; the Payme `account` is `{"invoice_id": "<id>"}` (RLS by `store_id`). */
@Entity('subscription_invoices')
export class SubscriptionInvoice {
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
  tariff_id: number;

  @ManyToOne(() => Tariff, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'tariff_id' })
  tariff: Tariff;

  /** UZS (so'm). The Payme amount is `round(amount * 100)` tiyin. */
  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericTransformer })
  amount: number;

  @Column({ type: 'int' })
  period_days: number;

  @Column({ type: 'varchar', length: 10, default: 'PENDING' })
  status: InvoiceStatus;

  @Column({ type: 'timestamptz', nullable: true })
  paid_at: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  /** Subscription snapshot taken when the payment was applied (NULL: there was none) — restored on refund. */
  @Column({ type: 'int', nullable: true })
  prev_tariff_id: number | null;

  @Column({ type: 'varchar', length: 10, nullable: true })
  prev_status: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  prev_period_start: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  prev_period_end: Date | null;
}
