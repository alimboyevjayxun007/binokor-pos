import {
  Column, CreateDateColumn, Entity, Index, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn,
} from 'typeorm';
import { Exclude } from 'class-transformer';
import { UserRole } from './enums.js';
import type { Order } from './order.entity.js';
import type { Payment } from './payment.entity.js';
import type { StockMovement } from './stock-movement.entity.js';
import type { Warehouse } from './warehouse.entity.js';

/** Brief 4.1 — foydalanuvchilar */
@Entity('users')
export class User {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 120 })
  full_name: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 160, unique: true })
  email: string;

  /** bcrypt hash. `Exclude` — hech qachon JSON javobga tushmasligi uchun. */
  @Exclude()
  @Column({ type: 'varchar', length: 255, select: false })
  password_hash: string;

  @Column({ type: 'enum', enum: UserRole, default: UserRole.SOTUVCHI })
  role: UserRole;

  @Column({ type: 'varchar', length: 20, nullable: true })
  phone: string | null;

  @Column({ type: 'boolean', default: true })
  is_active: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;

  /** Not a column: set by `UsersService.findAll` — whether the caller may edit or delete this account. */
  manageable?: boolean;

  @OneToMany('Order', 'user')
  orders: Order[];

  @OneToMany('Payment', 'user')
  payments: Payment[];

  @OneToMany('StockMovement', 'user')
  movements: StockMovement[];

  @OneToMany('Warehouse', 'manager')
  managed_warehouses: Warehouse[];
}
