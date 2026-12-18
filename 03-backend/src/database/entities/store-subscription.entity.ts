import {
  Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique, UpdateDateColumn,
} from 'typeorm';
import { Store } from './store.entity.js';
import { Tariff } from './tariff.entity.js';

export const SUBSCRIPTION_STATUSES = ['TRIAL', 'ACTIVE', 'PAST_DUE', 'EXPIRED'] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

/** ADR-16 — the current subscription of a store: one row per store (RLS by `store_id`). */
@Entity('store_subscriptions')
@Unique('uq_store_subscriptions_store', ['store_id'])
export class StoreSubscription {
  @PrimaryGeneratedColumn()
  id: number;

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

  @Column({ type: 'varchar', length: 10, default: 'TRIAL' })
  status: SubscriptionStatus;

  @Column({ type: 'timestamptz', nullable: true })
  trial_ends_at: Date | null;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  period_start: Date;

  @Column({ type: 'timestamptz' })
  period_end: Date;

  /** 7 / 3 / 1 — the last expiry reminder written by the expiry job (idempotency marker). */
  @Column({ type: 'int', nullable: true })
  last_reminder_days: number | null;

  @Column({ type: 'timestamptz', nullable: true })
  expired_at: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
