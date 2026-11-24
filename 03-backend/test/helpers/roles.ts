/**
 * B-bo'lim (RBAC) e2e testlari uchun umumiy yordamchi.
 *
 * `POST /auth/register` har doim `SOTUVCHI` yaratadi (SEC-01) — shuning
 * uchun ADMIN/MENEJER/OMBORCHI test foydalanuvchilarini to'g'ridan-to'g'ri
 * repozitoriy orqali yaratamiz (haqiqiy bcrypt hash bilan), so'ng
 * `POST /auth/login` orqali HAQIQIY tokenni olamiz — login oqimi ham shu
 * yo'l bilan sinaladi.
 */
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import bcrypt from 'bcrypt';
import request from 'supertest';
import { Store, User, UserRole, UserStore } from '../../src/database/entities/index.js';
import { runWithTenantContext } from '../../src/common/tenancy/tenant-context.js';

/**
 * MT-01/MT-08 (ACCEPTANCE-2.md) — "Asosiy do'kon"ning ID'si QATTIQ
 * KODLANMAYDI, nom orqali qidiriladi. Topilmasa ANIQ xato (jim
 * `undefined`/noto'g'ri do'kon EMAS).
 */
async function resolveMainStoreId(dataSource: DataSource): Promise<number> {
  const store = await dataSource.getRepository(Store).findOneBy({ name: "Asosiy do'kon" });
  if (!store) throw new Error("\"Asosiy do'kon\" topilmadi — 26-stores-and-tenancy.sql binokor_test'ga qo'llanganmi?");
  return store.id;
}

export const TEST_PASSWORD = 'Parol123!';

export interface RoleSession {
  id: number;
  email: string;
  role: UserRole;
  token: string;
}

/** Berilgan rol uchun foydalanuvchi yaratadi va login qilib tokenini qaytaradi. */
export async function createRoleSession(
  app: INestApplication,
  dataSource: DataSource,
  role: UserRole,
  uniqueSuffix: string,
): Promise<RoleSession> {
  const email = `e2e-${role.toLowerCase()}-${uniqueSuffix}@binokor.uz`;
  const usersRepo = dataSource.getRepository(User);

  const user = usersRepo.create({
    full_name: `E2E ${role}`,
    email,
    password_hash: await bcrypt.hash(TEST_PASSWORD, 10),
    role,
    is_active: true,
  });
  const saved = await usersRepo.save(user);

  // MT-01/A.6 — bu yordamchi `AuthService.register()`/`UsersService.create()`
  // ORQALI EMAS, to'g'ridan-to'g'ri repozitoriy orqali yaratadi, shuning
  // uchun avtomatik `user_stores` biriktiruvi YO'Q — qo'lda qo'shiladi, aks
  // holda `JwtStrategy.validate()` HAR BIR keyingi so'rovda "hali hech
  // qanday do'kon biriktirilmagan" bilan 401 qaytaradi (login o'zi buni
  // tekshirmaydi, shuning uchun bu xato faqat BIRINCHI himoyalangan
  // chaqiruvda ko'rinadi).
  // MT-06 — bu yordamchi HTTP so'rovdan TASHQARIDA, to'g'ridan-to'g'ri
  // `dataSource` orqali yozadi, shuning uchun `TenancyInterceptor` hech
  // qanday RLS kontekst o'rnatmagan (test infratuzilmasi — standalone
  // skriptlar bilan BIR XIL "tizim darajasidagi" yozuv, A.3/MT-10 naqshi).
  const storeId = await resolveMainStoreId(dataSource);
  await runWithTenantContext({ storeId, bypass: false }, () =>
    dataSource.getRepository(UserStore).save(
      dataSource.getRepository(UserStore).create({ user_id: saved.id, store_id: storeId }),
    ),
  );

  const res = await request(app.getHttpServer())
    .post('/api/v1/auth/login')
    .send({ email, password: TEST_PASSWORD })
    .expect(200);

  return { id: saved.id, email, role, token: res.body.data.access_token as string };
}

/** Barcha 4 rol uchun bir vaqtda sessiya yaratadi. */
export async function createAllRoleSessions(
  app: INestApplication,
  dataSource: DataSource,
  uniqueSuffix: string,
): Promise<Record<UserRole, RoleSession>> {
  const [admin, menejer, omborchi, sotuvchi] = await Promise.all([
    createRoleSession(app, dataSource, UserRole.ADMIN, uniqueSuffix),
    createRoleSession(app, dataSource, UserRole.MENEJER, uniqueSuffix),
    createRoleSession(app, dataSource, UserRole.OMBORCHI, uniqueSuffix),
    createRoleSession(app, dataSource, UserRole.SOTUVCHI, uniqueSuffix),
  ]);
  return {
    [UserRole.ADMIN]: admin,
    [UserRole.MENEJER]: menejer,
    [UserRole.OMBORCHI]: omborchi,
    [UserRole.SOTUVCHI]: sotuvchi,
  } as Record<UserRole, RoleSession>;
}

/** Testda yaratilgan barcha rol foydalanuvchilarini o'chiradi. */
export async function deleteRoleSessions(
  dataSource: DataSource,
  sessions: Record<UserRole, RoleSession>,
): Promise<void> {
  // MT-06 — `users` o'chirilganda `ON DELETE CASCADE` orqali `user_stores`
  // qatori HAM o'chadi; `user_stores`da RLS bor, shuning uchun bu cascade
  // HAM RLS kontekstisiz "ko'rinmas" qolib ketmasligi uchun bypass bilan.
  await runWithTenantContext({ storeId: null, bypass: true }, async () => {
    const usersRepo = dataSource.getRepository(User);
    await usersRepo.delete(Object.values(sessions).map((s) => s.id));
  });
}

/**
 * PRM (ACCEPTANCE-2.md, A.4) — SUPERADMIN sessiyasi: `createRoleSession`dan
 * FARQLI, ATAYLAB `user_stores`ga HECH QANDAY qator QO'SHMAYDI (A.4 —
 * "do'konlardan tashqarida", `user_stores`da NOLTA qator). `JwtStrategy.
 * validate()` SUPERADMIN uchun bu holatni maxsus yo'l bilan (assignment
 * talab qilmasdan) qabul qiladi — aks holda login muvaffaqiyatli bo'lsa
 * ham keyingi so'rovda "hali hech qanday do'kon biriktirilmagan" 401
 * bilan qulaydi (oddiy rollar uchun BIR XIL xato endi SUPERADMINga
 * QO'LLANMAYDI).
 */
export async function createSuperadminSession(
  app: INestApplication,
  dataSource: DataSource,
  uniqueSuffix: string,
): Promise<RoleSession> {
  const email = `e2e-superadmin-${uniqueSuffix}@binokor.uz`;
  const usersRepo = dataSource.getRepository(User);

  const user = usersRepo.create({
    full_name: 'E2E SUPERADMIN',
    email,
    password_hash: await bcrypt.hash(TEST_PASSWORD, 10),
    role: UserRole.SUPERADMIN,
    is_active: true,
  });
  const saved = await usersRepo.save(user);

  const res = await request(app.getHttpServer())
    .post('/api/v1/auth/login')
    .send({ email, password: TEST_PASSWORD })
    .expect(200);

  return { id: saved.id, email, role: UserRole.SUPERADMIN, token: res.body.data.access_token as string };
}

/** `createSuperadminSession`da yaratilgan foydalanuvchini o'chiradi (user_stores qatori yo'q, oddiy DELETE kifoya). */
export async function deleteSuperadminSession(dataSource: DataSource, session: RoleSession): Promise<void> {
  await dataSource.getRepository(User).delete(session.id);
}
