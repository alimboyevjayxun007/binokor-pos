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
import { User, UserRole } from '../../src/database/entities/index.js';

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
  const usersRepo = dataSource.getRepository(User);
  await usersRepo.delete(Object.values(sessions).map((s) => s.id));
}
