import {
  Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn,
} from 'typeorm';
import { WarehouseTransfer } from './warehouse-transfer.entity.js';
import { Product } from './product.entity.js';
import { numericTransformer } from './numeric.transformer.js';

/**
 * RET-06 — ko'chirish hujjati qatori.
 *
 * `quantity` — yuborilgan miqdor (o'zgarmas). `received_quantity` — qabul
 * qilish paytida kiritiladi; `quantity`dan kam bo'lsa farq yo'qotish
 * sifatida qoladi (hech qachon qaytarilmaydi) — `null` qabul qilinmaguncha.
 */
@Entity('warehouse_transfer_items')
@Check('"quantity" > 0')
export class WarehouseTransferItem {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  transfer_id: number;

  @ManyToOne(() => WarehouseTransfer, (transfer) => transfer.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'transfer_id' })
  transfer: WarehouseTransfer;

  @Index()
  @Column({ type: 'int' })
  product_id: number;

  @ManyToOne(() => Product, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'product_id' })
  product: Product;

  @Column({ type: 'numeric', precision: 14, scale: 3, transformer: numericTransformer })
  quantity: number;

  @Column({ type: 'numeric', precision: 14, scale: 3, nullable: true, transformer: numericTransformer })
  received_quantity: number | null;
}
