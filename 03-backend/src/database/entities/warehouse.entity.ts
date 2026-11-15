import {
  Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from './user.entity.js';
import type { Order } from './order.entity.js';
import type { Stock } from './stock.entity.js';
import type { StockMovement } from './stock-movement.entity.js';
import type { WarehouseTransfer } from './warehouse-transfer.entity.js';

/** Brief 4.5 — omborlar */
@Entity('warehouses')
export class Warehouse {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 120 })
  name: string;

  @Column({ type: 'text', nullable: true })
  address: string | null;

  @Column({ type: 'int', nullable: true })
  manager_id: number | null;

  @ManyToOne(() => User, (user) => user.managed_warehouses, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'manager_id' })
  manager: User | null;

  @Column({ type: 'boolean', default: true })
  is_active: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @OneToMany('Stock', 'warehouse')
  stock: Stock[];

  @OneToMany('StockMovement', 'warehouse')
  movements: StockMovement[];

  @OneToMany('Order', 'warehouse')
  orders: Order[];

  /** RET-06 — filiallararo ko'chirish: shu ombordan yuborilgan/shu omborga qabul qilingan hujjatlar. */
  @OneToMany('WarehouseTransfer', 'from_warehouse')
  outgoing_transfers: WarehouseTransfer[];

  @OneToMany('WarehouseTransfer', 'to_warehouse')
  incoming_transfers: WarehouseTransfer[];
}
