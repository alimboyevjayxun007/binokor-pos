import { Column, Entity, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import type { Product } from './product.entity.js';

/** Brief 4.3 — o'lchov birliklari */
@Entity('units')
export class Unit {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 50 })
  name: string;

  @Column({ type: 'varchar', length: 12 })
  short_name: string;

  @OneToMany('Product', 'unit')
  products: Product[];
}
