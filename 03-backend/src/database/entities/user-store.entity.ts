import {
  Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique,
} from 'typeorm';
import { User } from './user.entity.js';
import { Store } from './store.entity.js';

/**
 * MT-01/A.6 — foydalanuvchi ↔ do'kon ko'prik jadvali (M:N).
 *
 * `User.store_id` to'g'ridan-to'g'ri YO'Q (A.1 band 1 — `users.email` GLOBAL
 * UNIQUE, to'g'ridan-to'g'ri `store_id` bo'lsa bu cheklovni buzardi). Bosqich
 * 1'da (SUPERADMIN/SA-06 hali yo'q) har bir foydalanuvchi aynan BITTA
 * do'konga biriktirilgan bo'ladi — `JwtStrategy.validate()` shu yagona
 * qatorni o'qib `AuthUser.storeId`ni belgilaydi.
 */
@Entity('user_stores')
@Unique('uq_user_stores_user_store', ['user_id', 'store_id'])
export class UserStore {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ type: 'int' })
  user_id: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Index()
  @Column({ type: 'int' })
  store_id: number;

  @ManyToOne(() => Store, (store) => store.user_stores, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  store: Store;

  @CreateDateColumn({ type: 'timestamptz' })
  assigned_at: Date;

  @Column({ type: 'int', nullable: true })
  assigned_by: number | null;
}
