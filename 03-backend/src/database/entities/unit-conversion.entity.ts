import {
  Check, Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique,
} from 'typeorm';
import { Product } from './product.entity.js';
import { Unit } from './unit.entity.js';
import { numericTransformer } from './numeric.transformer.js';

/**
 * RET-01 (ACCEPTANCE.md, D-bo'lim) — mahsulotning bazaviy birligidan
 * FARQLI qo'shimcha sotuv birligi va uning koeffitsienti.
 *
 * Domen eksperti qat'iy rad etgan "har ikki birlik orasida alohida qator"
 * (N birlik => N*(N-1) juftlik, "qaysi birlik bazaviy" tushunchasi yo'q)
 * modeli O'RNIGA: har bir qator FAQAT bitta qo'shimcha birlikni
 * `product.base_unit_id`ga nisbatan bog'laydi —
 *   `miqdor_bazaviy_birlikda = miqdor_tanlangan_birlikda * factor_to_base`.
 * Bazaviy birlikning o'zi uchun qator SHART EMAS (`factor_to_base = 1`
 * qabul qilinadi) — faqat qo'shimcha birliklar (qop, palet, quti) uchun.
 */
@Entity('unit_conversions')
@Unique(['product_id', 'unit_id'])
@Check('"factor_to_base" > 0')
export class UnitConversion {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  product_id: number;

  @ManyToOne(() => Product, (product) => product.unit_conversions, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'product_id' })
  product: Product;

  @Column({ type: 'int' })
  unit_id: number;

  @ManyToOne(() => Unit, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'unit_id' })
  unit: Unit;

  @Column({ type: 'numeric', precision: 14, scale: 6, transformer: numericTransformer })
  factor_to_base: number;
}
