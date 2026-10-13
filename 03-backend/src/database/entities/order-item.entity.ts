import { Check, Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Order } from './order.entity.js';
import { Product } from './product.entity.js';
import { numericTransformer } from './numeric.transformer.js';

/** Brief 4.11 — sotuv tarkibi */
@Entity('order_items')
@Check('"quantity" > 0')
export class OrderItem {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  order_id: number;

  @ManyToOne(() => Order, (order) => order.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'order_id' })
  order: Order;

  @Column({ type: 'int' })
  product_id: number;

  @ManyToOne(() => Product, (product) => product.order_items, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'product_id' })
  product: Product;

  @Column({ type: 'numeric', precision: 14, scale: 3, transformer: numericTransformer })
  quantity: number;

  /**
   * Narx sotuv paytidagi holatda saqlanadi. Mahsulot narxi keyin o'zgarsa,
   * eski sotuv summasi o'zgarmasligi kerak.
   */
  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericTransformer })
  unit_price: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericTransformer })
  total_price: number;
}
