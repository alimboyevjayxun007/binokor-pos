import {
  Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn,
} from 'typeorm';
import { TransferStatus } from './enums.js';
import { Warehouse } from './warehouse.entity.js';
import { User } from './user.entity.js';
import type { WarehouseTransferItem } from './warehouse-transfer-item.entity.js';
import { Store } from './store.entity.js';

/**
 * RET-06 — filiallararo tovar ko'chirish hujjati.
 *
 * Yaratilganda darhol `from_warehouse_id`dan CHIQIM yoziladi va status
 * `YUBORILDI` bo'ladi (tovar hali yo'lda — `to_warehouse_id`ga KIRIM
 * YO'Q). `PATCH /warehouse-transfers/:id/receive` qabul qiluvchi omborga
 * KIRIM yozib, statusni `QABUL_QILINDI`ga o'tkazadi. Shu bosqichgacha
 * (`YUBORILDI`) hujjat bekor qilinishi mumkin — `from`ga ortga KIRIM
 * yoziladi.
 *
 * MT-01/MT-05 (A.1 band 20) — `store_id` to'g'ridan-to'g'ri; ikki tomon
 * (`from_warehouse_id`/`to_warehouse_id`) BIR XIL store'ga tegishli ekani
 * `WarehouseTransfersService`da tekshiriladi (do'konlar orasida "ko'chirish"
 * tushunchasi YO'Q — bu alohida biznes, ulgurji sotuv bo'lardi).
 */
@Entity('warehouse_transfers')
@Check('"from_warehouse_id" != "to_warehouse_id"')
export class WarehouseTransfer {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ type: 'int' })
  store_id: number;

  @ManyToOne(() => Store, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'store_id' })
  store: Store;

  @Column({ type: 'int' })
  from_warehouse_id: number;

  @ManyToOne(() => Warehouse, (warehouse) => warehouse.outgoing_transfers, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'from_warehouse_id' })
  from_warehouse: Warehouse;

  @Column({ type: 'int' })
  to_warehouse_id: number;

  @ManyToOne(() => Warehouse, (warehouse) => warehouse.incoming_transfers, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'to_warehouse_id' })
  to_warehouse: Warehouse;

  @Index()
  @Column({ type: 'enum', enum: TransferStatus, default: TransferStatus.YUBORILDI })
  status: TransferStatus;

  @Column({ type: 'int' })
  sent_by: number;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'sent_by' })
  sender: User;

  @Column({ type: 'int', nullable: true })
  received_by: number | null;

  @ManyToOne(() => User, { onDelete: 'RESTRICT', nullable: true })
  @JoinColumn({ name: 'received_by' })
  receiver: User | null;

  @CreateDateColumn({ type: 'timestamptz' })
  sent_at: Date;

  @Column({ type: 'timestamptz', nullable: true })
  received_at: Date | null;

  @Column({ type: 'text', nullable: true })
  note: string | null;

  @OneToMany('WarehouseTransferItem', 'transfer')
  items: WarehouseTransferItem[];
}
