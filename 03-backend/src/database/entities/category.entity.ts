import {
  Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn,
} from 'typeorm';
import type { Product } from './product.entity.js';

/** Brief 4.2 — kategoriyalar (ierarxik, o'ziga FK) */
@Entity('categories')
export class Category {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 120, unique: true })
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
