import { Entity, PrimaryColumn } from 'typeorm';
import { UserRole } from './enums.js';

/**
 * PRM-01 (ACCEPTANCE-2.md, A.5) — "rol standart beradi" qatlami DATA
 * sifatida: mavjud `@Roles()` dekorator matritsasining AYNAN ko'chirmasi
 * (`common/permissions/route-permission-map.ts` + `role-permissions-
 * consistency.spec.ts` ikkisi hech qachon jim chetlashmasligini
 * tasdiqlaydi). **Bu jadval `RolesGuard` tomonidan O'QILMAYDI** — u hamon
 * faqat dekoratordan ishlaydi (A.5 — "ikki tizim parallel yashaydi").
 * Faqat YANGI `PermissionsGuard`/effektiv ruxsat hisob-kitobi
 * (`JwtStrategy.validate()`) shu jadvaldan foydalanadi.
 *
 * Global (do'kon-skopli EMAS) — `store_id` YO'Q, shuning uchun RLS
 * qo'llanmaydi (vazifa topshirig'i, "permissions va role_permissions —
 * global, ularga RLS kerak emas").
 */
@Entity('role_permissions')
export class RolePermission {
  @PrimaryColumn({ type: 'enum', enum: UserRole })
  role: UserRole;

  @PrimaryColumn({ type: 'varchar', length: 60 })
  permission_code: string;
}
