import {
  Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import type { Product } from './product.entity.js';
import { Store } from './store.entity.js';

/**
 * Brief 4.2 — kategoriyalar (ierarxik, o'ziga FK)
 *
 * MT-01 (ACCEPTANCE-2.md, A.1 band 2) — `store_id` TO'G'RIDAN-TO'G'RI: har
 * do'kon o'z kategoriya daraxtini yuritadi, `parent_id` ierarxiyasi do'kon
 * ICHIDA yopiq bo'lishi SHART (aks holda bir do'kon boshqasining
 * kategoriyasini "parent" qilib ko'rsatishi mumkin — `CategoriesService`
 * shu invariantni tekshiradi).
 */
@Entity('categories')
@Unique('uq_categories_store_slug', ['store_id', 'slug'])
export class Category {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ type: 'int' })
  store_id: number;

  @ManyToOne(() => Store, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'store_id' })
  store: Store;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({ type: 'varchar', length: 120 })
  slug: string;

  @Column({ type: 'int', nullable: true })
  parent_id: number | null;

  /** Ota kategoriya o'chirilsa, bolalari ildiz darajasiga ko'tariladi. */
  @ManyToOne(() => Category, (category) => category.children, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'parent_id' })
  parent: Category | null;

  @OneToMany(() => Category, (category) => category.parent)
  children: Category[];

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @OneToMany('Product', 'category')
  products: Product[];
}
