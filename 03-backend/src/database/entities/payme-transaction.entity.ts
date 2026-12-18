import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { Store } from './store.entity.js';
import { SubscriptionInvoice } from './subscription-invoice.entity.js';

/** bigint columns arrive from `pg` as strings; millisecond timestamps fit a JS number. */
const bigintTransformer = {
  to: (value: number | null) => value,
  from: (value: string | null) => (value === null ? null : Number(value)),
};

/**
 * ADR-16 — a Payme Merchant API transaction (RLS by `store_id`).
 * `state`: 1 created, 2 performed, -1 cancelled before perform, -2 refunded.
 * All `*_time` columns are Unix milliseconds, `0` = not happened. Card data is never stored.
 */
@Entity('payme_transactions')
@Unique('uq_payme_transactions_payme_id', ['payme_id'])
export class PaymeTransaction {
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
  invoice_id: number;

  @ManyToOne(() => SubscriptionInvoice, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'invoice_id' })
  invoice: SubscriptionInvoice;

  @Column({ type: 'varchar', length: 24 })
  payme_id: string;

  @Column({ type: 'bigint', transformer: bigintTransformer })
  payme_time: number;

  @Column({ type: 'bigint', transformer: bigintTransformer })
  amount_tiyin: number;

  @Column({ type: 'smallint' })
  state: 1 | 2 | -1 | -2;

  @Column({ type: 'smallint', nullable: true })
  reason: number | null;

  @Column({ type: 'bigint', default: 0, transformer: bigintTransformer })
  create_time: number;

  @Column({ type: 'bigint', default: 0, transformer: bigintTransformer })
  perform_time: number;

  @Column({ type: 'bigint', default: 0, transformer: bigintTransformer })
  cancel_time: number;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;
}
