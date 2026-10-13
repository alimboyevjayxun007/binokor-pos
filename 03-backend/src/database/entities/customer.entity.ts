import {
  Column, CreateDateColumn, Entity, Index, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn,
} from 'typeorm';
import { CustomerType } from './enums.js';
import { numericTransformer } from './numeric.transformer.js';
import type { Order } from './order.entity.js';

/** Brief 4.9 — mijozlar */
@Entity('customers')
export class Customer {
  @PrimaryGeneratedColumn()
  id: number;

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

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;

  @OneToMany('Order', 'customer')
  orders: Order[];
}
