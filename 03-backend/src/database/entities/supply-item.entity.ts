import {
  Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn,
} from 'typeorm';
import { Supply } from './supply.entity.js';
import { Product } from './product.entity.js';
import { numericTransformer } from './numeric.transformer.js';

/** RET-05 — faktura qatori: bitta mahsulot, miqdor va kelish narxi. */
@Entity('supply_items')
@Check('"quantity" > 0')
@Check('"purchase_price" >= 0')
export class SupplyItem {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  supply_id: number;

  @ManyToOne(() => Supply, (supply) => supply.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'supply_id' })
  supply: Supply;

  @Index()
  @Column({ type: 'int' })
  product_id: number;

  @ManyToOne(() => Product, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'product_id' })
  product: Product;

  @Column({ type: 'numeric', precision: 14, scale: 3, transformer: numericTransformer })
  quantity: number;

  /** Faktura bo'yicha kelish narxi — mahsulotning joriy `purchase_price`iga TA'SIR QILMAYDI (D1 maydoni). */
  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericTransformer })
  purchase_price: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericTransformer })
  total_price: number;
}
