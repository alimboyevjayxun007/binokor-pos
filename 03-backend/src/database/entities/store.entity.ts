import {
  Column, CreateDateColumn, Entity, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn,
} from 'typeorm';
import type { UserStore } from './user-store.entity.js';

/**
 * MT-01 (ACCEPTANCE-2.md, A.1) — mustaqil qurilish mollari do'koni (tenant).
 *
 * `warehouses` (filial) BILAN ARALASHTIRILMAYDI (ACCEPTANCE-2.md C.3-band 1):
 * bitta `Store` bir nechta `Warehouse`ga ega bo'lishi mumkin, lekin ikki
 * `Store` BUTUNLAY mustaqil biznes — boshqa egasi, xodimlari, mijozlari.
 *
 * `name` UNIQUE EMAS (A.1/MT-01 chekka holati — ikki mustaqil do'kon
 * tasodifan bir xil nom tanlashi mumkin, biznes cheklovi yo'q).
 */
@Entity('stores')
export class Store {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 150 })
  name: string;

  @Column({ type: 'varchar', length: 200, nullable: true })
  legal_name: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  inn: string | null;

  @Column({ type: 'text', nullable: true })
  address: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  phone: string | null;

  /**
   * MT-07 — `false` bo'lsa do'konning BARCHA xodimlari login qila olmaydi
   * (`JwtStrategy.validate()`), lekin mavjud ma'lumot/tarix TEGILMAYDI
   * (soft-disable, jismoniy o'chirish EMAS).
   */
  @Column({ type: 'boolean', default: true })
  is_active: boolean;

  /** ADR-16 — `true`: staff may only reach `@AllowWhenRestricted()` routes (402 SUBSCRIPTION_REQUIRED otherwise). */
  @Column({ type: 'boolean', default: false })
  access_restricted: boolean;

  /** ADR-16 — `SUBSCRIPTION_EXPIRED` (set by the expiry job, lifted by payment) or `MANUAL` (SUPERADMIN only). */
  @Column({ type: 'varchar', length: 30, nullable: true })
  restricted_reason: 'SUBSCRIPTION_EXPIRED' | 'MANUAL' | null;

  @Column({ type: 'timestamptz', nullable: true })
  restricted_at: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;

  @OneToMany('UserStore', 'store')
  user_stores: UserStore[];
}
