import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

/**
 * PRM-01 (ACCEPTANCE-2.md, A.5) — ruxsat kataloogi: tizimda mavjud BARCHA
 * ruxsat kodlari ("nima qilish mumkin" ro'yxati). `docs/ishlar/
 * PRM-RUXSATLAR.md` B.1 jadvalidan 50 kod bilan seedlanadi
 * (`04-database/sql/28-permissions-model.sql`, `01-schema.sql`) — 46 tasi
 * do'kon endpointlarining standart matritsasidan olingan, 4 tasi SUPERADMIN-only
 * platforma kodi (nachalnik ko'rigi 2026-11-25: hujjatdagi "49"/"45" oddiy
 * hisob xatosi edi, haqiqiy son — kod va seed — 50/46).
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
