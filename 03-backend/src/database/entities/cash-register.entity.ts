import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { Store } from './store.entity.js';
import { Warehouse } from './warehouse.entity.js';

export const PRINTER_CONNECTIONS = ['BROWSER', 'NETWORK', 'USB'] as const;
export type PrinterConnection = (typeof PRINTER_CONNECTIONS)[number];

export const PAPER_WIDTHS = [58, 80] as const;
export type PaperWidth = (typeof PAPER_WIDTHS)[number];

/**
 * ADR-13 — a cash register of a store, placed in one of its warehouses
 * (`31-cash-registers.sql`, RLS by `store_id`).
 *
 * `printer_connection`:
 *   - `BROWSER` — the receipt is printed through the browser dialog;
 *   - `NETWORK` — raw ESC/POS over TCP to `printer_host:printer_port`;
 *   - `USB`     — the OS printer/queue `printer_name`, used by the desktop app.
 *
 * Registers are never deleted, only deactivated (`is_active = false`).
 */
@Entity('cash_registers')
@Unique('uq_cash_registers_warehouse_name', ['warehouse_id', 'name'])
export class CashRegister {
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

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({ type: 'varchar', length: 10, default: 'BROWSER' })
  printer_connection: PrinterConnection;

  @Column({ type: 'varchar', length: 255, nullable: true })
  printer_host: string | null;

  @Column({ type: 'int', nullable: true })
  printer_port: number | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  printer_name: string | null;

  @Column({ type: 'smallint', default: 80 })
  paper_width: PaperWidth;

  /** Factory serial number of the register. */
  @Column({ type: 'varchar', length: 50, nullable: true })
  serial_number: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  fiscal_module_number: string | null;

  @Column({ type: 'boolean', default: true })
  is_active: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
