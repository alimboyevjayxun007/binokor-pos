import { UserRole } from '../../../database/entities/enums.js';

/**
 * PRM (ACCEPTANCE-2.md, A.4/PRM-06) — `UserRole` enumiga `SUPERADMIN`
 * qo'shilgandan keyin PAYDO BO'LGAN teshik: `CreateUserDto`/`UpdateUserDto`
 * ilgari `@IsEnum(UserRole)` ishlatardi — bu ENDI `SUPERADMIN`ni ham
 * qabul qiluvchi qiymat qilib qo'yardi, ya'ni oddiy do'kon ADMINi
 * `POST /users`/`PATCH /users/:id {role:'SUPERADMIN'}` orqali o'ziga yoki
 * boshqa xodimga PLATFORMA darajasidagi rolni TAYINLAB OLISHI mumkin
 * bo'lardi — bu PRM-06ning aynan oldini olmoqchi bo'lgan huquq kengaytirish
 * (privilege escalation) stsenariysi, faqat yo'nalishi boshqa (rol
 * tayinlash, ruxsat berish emas).
 *
 * `users.controller.ts`/`users.service.ts` O'ZGARTIRILMAYDI (PRM-03 —
 * mavjud 17 controller tegilmaydi), lekin DTO darajasidagi tekshiruv bu
 * qoidaga KIRMAYDI (controller/guard EMAS) — shuning uchun shu yerda,
 * "default deny" tamoyili bilan (yangi rol avtomatik hech kimga
 * TAYINLANMAYDI, faqat ANIQ migratsiya/skript orqali) yopiladi.
 * `SUPERADMIN` foydalanuvchisi FAQAT to'g'ridan-to'g'ri DB/seed orqali
 * yaratiladi (SA-01/02gacha — bu bosqichda SA paneli yo'q).
 */
export const ASSIGNABLE_USER_ROLES = [
  UserRole.ADMIN,
  UserRole.MENEJER,
  UserRole.OMBORCHI,
  UserRole.SOTUVCHI,
] as const;
