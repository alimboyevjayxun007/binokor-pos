import {
  Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn,
} from 'typeorm';
import { MovementReference, MovementType } from './enums.js';
import { Product } from './product.entity.js';
import { User } from './user.entity.js';
import { Warehouse } from './warehouse.entity.js';
import { numericTransformer } from './numeric.transformer.js';
import { Store } from './store.entity.js';

/**
 * Brief 4.8 — ombor harakatlari jurnali.
 *
 * Bu jadval HECH QACHON tahrirlanmaydi yoki o'chirilmaydi — u qoldiq qanday
 * o'zgarganining tarixi. Xato bo'lsa, teskari `KORREKSIYA` yoziladi.
 *
 * MT-01 (A.1 band 8) — `store_id` to'g'ridan-to'g'ri: mustaqil `GET
 * /stock-movements` ro'yxati bor, to'g'ridan-to'g'ri filtr zarur.
 */
@Entity('stock_movements')
@Check('"quantity" > 0')
export class StockMovement {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ type: 'int' })
  store_id: number;

  @ManyToOne(() => Store, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'store_id' })
  store: Store;

  @Column({ type: 'int' })
  product_id: number;

  @ManyToOne(() => Product, (product) => product.movements, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'product_id' })
  product: Product;

  @Column({ type: 'int' })
  warehouse_id: number;

  @ManyToOne(() => Warehouse, (warehouse) => warehouse.movements, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'warehouse_id' })
  warehouse: Warehouse;

  @Index()
  @Column({ type: 'enum', enum: MovementType })
  type: MovementType;

  /** Har doim musbat — yo'nalish `type` orqali aniqlanadi */
  @Column({ type: 'numeric', precision: 14, scale: 3, transformer: numericTransformer })
  quantity: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0, transformer: numericTransformer })
  unit_price: number;

  @Column({ type: 'enum', enum: MovementReference, nullable: true })
  reference_type: MovementReference | null;

  @Column({ type: 'int', nullable: true })
  reference_id: number | null;

  /**
   * RET-07 — faqat `KORREKSIYA` uchun ma'noga ega: `true` bo'lsa
   * inventarizatsiyada chiqqan ORTIQCHA tovar qoldiqqa QO'SHILADI,
   * `false`/`null` bo'lsa (orqaga moslik — eski yozuvlar) hozirgidek
   * AYIRILADI. `KIRIM`/`CHIQIM` uchun har doim `null` — ularning yo'nalishi
   * `type` ustunining o'zi orqali aniqlanadi.
   */
  @Column({ type: 'boolean', nullable: true })
  is_increase: boolean | null;

  @Column({ type: 'text', nullable: true })
  note: string | null;

  @Column({ type: 'int' })
  user_id: number;

  @ManyToOne(() => User, (user) => user.movements, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Index()
  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;
}
