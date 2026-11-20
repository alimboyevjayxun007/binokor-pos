import {
  Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn,
} from 'typeorm';
import type { Product } from './product.entity.js';
import type { Supply } from './supply.entity.js';
import type { SupplierPayment } from './supplier-payment.entity.js';
import { Store } from './store.entity.js';

/** Brief 4.4 — yetkazib beruvchilar. MT-01 (A.1 band 4) — `store_id` to'g'ridan-to'g'ri. */
@Entity('suppliers')
export class Supplier {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ type: 'int' })
  store_id: number;

  @ManyToOne(() => Store, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'store_id' })
  store: Store;

  @Column({ type: 'varchar', length: 150 })
  name: string;

  @Column({ type: 'varchar', length: 120, nullable: true })
  contact_person: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  phone: string | null;

  @Column({ type: 'varchar', length: 160, nullable: true })
  email: string | null;

  @Column({ type: 'text', nullable: true })
  address: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  inn: string | null;

  @Column({ type: 'boolean', default: true })
  is_active: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @OneToMany('Product', 'supplier')
  products: Product[];

  /** RET-05 — qarz daftari: `SuppliersService.findOne` shu ikkisidan `debt`ni so'rov vaqtida hisoblaydi. */
  @OneToMany('Supply', 'supplier')
  supplies: Supply[];

  @OneToMany('SupplierPayment', 'supplier')
  payments: SupplierPayment[];
}
