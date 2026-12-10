import {
  Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from './user.entity.js';
import { Warehouse } from './warehouse.entity.js';
import { numericTransformer } from './numeric.transformer.js';
import { Store } from './store.entity.js';
import { CashRegister } from './cash-register.entity.js';

/**
 * MT-01 (A.1 band 23) — `store_id` to'g'ridan-to'g'ri: mustaqil `GET
 * /cash-shifts` ro'yxati bor.
 *
 * POS-03 (ACCEPTANCE.md, E-bo'lim) — kassa smenasi (X/Z hisobot).
 *
 * Bir ombor uchun bir vaqtda faqat BITTA `OCHIQ` smena bo'lishi mumkin —
 * `22-cash-shifts.sql` shu invariantni qisman UNIQUE indeks bilan DB
 * darajasida ham ta'minlaydi (`WHERE status = 'OCHIQ'`), shuning uchun
 * parallel "ochish" so'rovlari poyga holatiga tushmaydi (Postgres unique
 * indeks constraint buzilishini 23505 xatosi bilan rad etadi).
 *
 * `expected_cash`/`actual_cash`/`difference` FAQAT smena YOPILGANDA
 * yoziladi (Z-hisobot) — ochiq smenada ular `NULL`, X-hisobot
 * (`CashShiftsService.currentReport`) kutilgan summani HAR SAFAR jonli
 * hisoblaydi, hech narsa saqlamaydi.
 */
@Entity('cash_shifts')
export class CashShift {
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
  warehouse_id: number;

  @ManyToOne(() => Warehouse, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'warehouse_id' })
  warehouse: Warehouse;

  /**
   * ADR-13 — the register the shift runs on. `null` for warehouses without an
   * active register (the old behaviour: one open shift per warehouse).
   */
  @Index()
  @Column({ type: 'int', nullable: true })
  cash_register_id: number | null;

  @ManyToOne(() => CashRegister, { onDelete: 'RESTRICT', nullable: true })
  @JoinColumn({ name: 'cash_register_id' })
  cash_register: CashRegister | null;

  @Column({ type: 'int' })
  opened_by: number;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'opened_by' })
  opened_by_user: User;

  @CreateDateColumn({ type: 'timestamptz' })
  opened_at: Date;

  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0, transformer: numericTransformer })
  starting_cash: number;

  @Column({ type: 'int', nullable: true })
  closed_by: number | null;

  @ManyToOne(() => User, { onDelete: 'RESTRICT', nullable: true })
  @JoinColumn({ name: 'closed_by' })
  closed_by_user: User | null;

  @Column({ type: 'timestamptz', nullable: true })
  closed_at: Date | null;

  /** Z-hisobot: `starting_cash + Σnaqd to'lov − Σnaqd qaytarish` (yopilganda muhrlanadi). */
  @Column({ type: 'numeric', precision: 14, scale: 2, nullable: true, transformer: numericTransformer })
  expected_cash: number | null;

  /** Kassir sanagan haqiqiy naqd summa. `is_forced=true` bo'lsa `NULL` ("tasdiqlanmagan"). */
  @Column({ type: 'numeric', precision: 14, scale: 2, nullable: true, transformer: numericTransformer })
  actual_cash: number | null;

  /** `actual_cash − expected_cash` (musbat — ortiqcha, manfiy — kamomad). */
  @Column({ type: 'numeric', precision: 14, scale: 2, nullable: true, transformer: numericTransformer })
  difference: number | null;

  @Index()
  @Column({ type: 'varchar', length: 10, default: 'OCHIQ' })
  status: 'OCHIQ' | 'YOPIQ';

  /**
   * ACCEPTANCE.md POS-03 "chekka holatlar" — ADMIN ochiq qolgan smenani
   * (masalan kassir hisoblamasdan ketgan) majburan yopishi mumkin:
   * `actual_cash`/`difference` `NULL` qoladi, shu bayroq bilan UI'da
   * "tasdiqlanmagan" deb aniq belgilanadi.
   */
  @Column({ type: 'boolean', default: false })
  is_forced: boolean;
}
