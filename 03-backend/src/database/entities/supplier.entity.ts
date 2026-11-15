import { Column, CreateDateColumn, Entity, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import type { Product } from './product.entity.js';
import type { Supply } from './supply.entity.js';
import type { SupplierPayment } from './supplier-payment.entity.js';

/** Brief 4.4 — yetkazib beruvchilar */
@Entity('suppliers')
export class Supplier {
  @PrimaryGeneratedColumn()
  id: number;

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
