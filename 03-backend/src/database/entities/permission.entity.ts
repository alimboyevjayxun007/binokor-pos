import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

/**
 * PRM-01 (ACCEPTANCE-2.md, A.5) — ruxsat kataloogi: tizimda mavjud BARCHA
 * ruxsat kodlari ("nima qilish mumkin" ro'yxati). `docs/ishlar/
 * PRM-RUXSATLAR.md` B.1 jadvalidan 49 kod bilan seedlanadi
 * (`04-database/sql/28-permissions-model.sql`) — 45 tasi mavjud `@Roles()`
 * matritsasidan AYNAN ko'chirilgan, 4 tasi SUPERADMIN-only platforma kodi.
 *
 * `code` PK — tabiiy kalit (masalan `products.create`), SURROGATE `id`
 * shart emas: kod o'zi barqaror, inson o'qiy oladigan identifikator.
 */
@Entity('permissions')
export class Permission {
  @PrimaryColumn({ type: 'varchar', length: 60 })
  code: string;

  @Column({ type: 'text' })
  description: string;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;
}
