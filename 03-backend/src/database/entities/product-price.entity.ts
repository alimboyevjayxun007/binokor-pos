import { Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { Product } from './product.entity.js';
import { PriceType } from './enums.js';
import { numericTransformer } from './numeric.transformer.js';

/**
 * RET-02 (ACCEPTANCE.md, D-bo'lim) — mahsulotning mijoz narx toifasi
 * (CHAKANA/USTA/ULGURJI) bo'yicha narxi.
 *
 * Yozuv topilmasa (masalan mahsulotda faqat CHAKANA narxi kiritilgan, lekin
 * ULGURJI mijoz sotib olmoqda) `products.sale_price`ga FALLBACK qilinadi —
 * xato bermaydi (`OrdersService`/`common/price-tier.util.ts`).
 */
@Entity('product_prices')
@Unique(['product_id', 'price_type'])
export class ProductPrice {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  product_id: number;

  @ManyToOne(() => Product, (product) => product.prices, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'product_id' })
  product: Product;

  @Column({ type: 'varchar', length: 20 })
  price_type: PriceType;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericTransformer })
  price: number;
}
