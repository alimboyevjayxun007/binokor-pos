import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, Unique, UpdateDateColumn } from 'typeorm';
import { numericTransformer } from './numeric.transformer.js';

/**
 * ADR-15 — a subscription tariff (`33-subscriptions.sql`). GLOBAL table: no
 * `store_id`, no RLS. Never deleted, only deactivated. A `NULL` limit means
 * unlimited.
 */
@Entity('tariffs')
@Unique('uq_tariffs_code', ['code'])
export class Tariff {
  @PrimaryGeneratedColumn()
  id: number;

  /** Immutable after creation. */
  @Column({ type: 'varchar', length: 50 })
  code: string;

  @Column({ type: 'varchar', length: 150 })
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  /** UZS. */
  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0, transformer: numericTransformer })
  price: number;

  @Column({ type: 'int' })
  period_days: number;

  @Column({ type: 'int', default: 0 })
  trial_days: number;

  @Column({ type: 'int', nullable: true })
  max_users: number | null;

  @Column({ type: 'int', nullable: true })
  max_warehouses: number | null;

  @Column({ type: 'int', nullable: true })
  max_products: number | null;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  features: Record<string, unknown>;

  @Column({ type: 'boolean', default: true })
  is_active: boolean;

  @Column({ type: 'int', default: 0 })
  sort_order: number;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
