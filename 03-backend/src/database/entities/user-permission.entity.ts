import {
  Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique,
} from 'typeorm';
import { User } from './user.entity.js';
import { Store } from './store.entity.js';

/**
 * PRM-02 (ACCEPTANCE-2.md, A.5) — foydalanuvchi darajasidagi OVERRIDE
 * (grant/revoke), rol standartidan farqli aniq ruxsat. Effektiv ruxsat
 * formulasi:
 *
 *   effective(user, store) =
 *     (role_permissions[user.role] ∪ user_permissions[grant=true, store])
 *     \ user_permissions[grant=false, store]
 *
 * (`JwtStrategy.validate()` da hisoblanadi, PRM-05 — keshlanmaydi, har
 * so'rovda qayta).
 *
 * `store_id` BOR (do'kon-skopli override — PRM-07: faqat foydalanuvchi
 * `user_stores`da biriktirilgan do'kon uchun) — shuning uchun bu jadval
 * KRITIK texnik shartga ko'ra RLS'ga KIRADI (`store_id` ustuni bor har bir
 * jadvalda RLS, `04-database/sql/28-...sql`). SUPERADMIN (bu jadvalni
 * BOSHQARUVCHI, lekin storeId=null) uchun servis `withSuperadminContext()`/
 * aniq bypass orqali ishlaydi (A.3 — "aniq, ko'rinadigan bypass").
 *
 * `UNIQUE(user_id, store_id, permission_code)` — bir xil uch yoqlamaga
 * ikkinchi PATCH mavjud qatorni UPSERT qiladi (C.3 chekka holati),
 * `granted`ni standart holatga qaytarish esa qatorni BUTUNLAY o'chiradi
 * (`DELETE /superadmin/users/:id/permissions/:code`).
 */
@Entity('user_permissions')
@Unique('uq_user_permissions_user_store_code', ['user_id', 'store_id', 'permission_code'])
export class UserPermission {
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

  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  store: Store;

  @Index()
  @Column({ type: 'varchar', length: 60 })
  permission_code: string;

  /** `true` — aniq GRANT (rol standartida bo'lmasa ham qo'shadi); `false` — aniq DENY (rol bersa ham olib tashlaydi, HAR DOIM ustun). */
  @Column({ type: 'boolean' })
  granted: boolean;

  /** PRM-04 — audit uchun "kim berdi" (odatda SUPERADMIN `id`si). Foydalanuvchi o'chirilsa — `null` (tarix saqlanadi). */
  @Index()
  @Column({ type: 'int', nullable: true })
  granted_by: number | null;

  @CreateDateColumn({ type: 'timestamptz' })
  granted_at: Date;
}
