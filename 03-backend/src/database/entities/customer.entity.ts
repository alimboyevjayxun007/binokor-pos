import {
  Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { CustomerType, PriceType } from './enums.js';
import { numericTransformer } from './numeric.transformer.js';
import type { Order } from './order.entity.js';
import { Store } from './store.entity.js';

/**
 * Brief 4.9 — mijozlar.
 *
 * MT-01 (A.1 band 9) — `store_id` to'g'ridan-to'g'ri: PII (`full_name`,
 * `phone`, `inn`) — O'RQ-547 bo'yicha eng yuqori xavf toifasi, do'konlar
 * orasida sizishi MUTLAQO yo'l qo'yilmaydi.
 */
@Entity('customers')
export class Customer {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ type: 'int' })
  store_id: number;

  @ManyToOne(() => Store, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'store_id' })
  store: Store;

  @Index()
  @Column({ type: 'varchar', length: 150 })
  full_name: string;

  @Column({ type: 'enum', enum: CustomerType, default: CustomerType.JISMONIY })
  type: CustomerType;

  @Column({ type: 'varchar', length: 20, nullable: true })
  phone: string | null;

  @Column({ type: 'varchar', length: 160, nullable: true })
  email: string | null;

  @Column({ type: 'text', nullable: true })
  address: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  inn: string | null;

  /**
   * Qarz — sotuvlardan hisoblanadigan yig'indi (brief 5.6). Alohida ustun
   * sifatida saqlanadi, chunki mijozlar ro'yxatini qarz bo'yicha saralash
   * kerak va har safar JOIN qilish qimmat tushadi.
   */
  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0, transformer: numericTransformer })
  debt: number;

  /**
   * RET-02 — mijoz narx toifasi. Yangi sotuvda mahsulot narxi avtomatik shu
   * toifaga moslanadi (`product_prices`, topilmasa `sale_price` fallback).
   * PG ENUM emas, VARCHAR (`enums.ts`dagi `PriceType` izohiga qarang) —
   * `11-price-tiers.sql`dagi `CHECK` DB darajasida qiymatni cheklaydi.
   */
  @Column({ type: 'varchar', length: 20, default: PriceType.CHAKANA })
  price_type: PriceType;

  /**
   * RET-03 — kredit limiti. `0` = limitsiz (tekshiruv yo'q — ba'zi mijozga
   * chegarasiz ishonch, regress yo'q). `OrdersService.create` yangi sotuv
   * qarzni oshirib bu qiymatdan oshsa, `409` bilan rad etadi.
   */
  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0, transformer: numericTransformer })
  debt_limit: number;

  /** RET-03 — nasiya to'lov muddati (kun). `orders.due_date = created_at + shu qiymat`. */
  @Column({ type: 'int', default: 15 })
  default_payment_days: number;

  /**
   * O'RQ-547 — mijozning o'z ma'lumotini o'chirtirish huquqi.
   *
   * Sotuv tarixi bor mijoz jismonan o'chirilmaydi (`orders.customer_id ON
   * DELETE RESTRICT`), shuning uchun PII maydonlari `NULL`ga almashtiriladi
   * va shu bayroq qo'yiladi — qayta anonimlashtirishning oldini oladi.
   */
  @Column({ type: 'boolean', default: false })
  is_anonymized: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;

  @OneToMany('Order', 'customer')
  orders: Order[];
}
