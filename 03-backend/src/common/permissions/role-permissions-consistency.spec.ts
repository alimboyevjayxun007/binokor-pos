/**
 * PRM-01 (ACCEPTANCE-2.md, A.5/E.1) — "ikki mustaqil ro'yxat (`@Roles()`
 * dekorator va `role_permissions` jadvali) hech qachon JIM chetlashmasligi"
 * ni avtomatik tasdiqlovchi test. `docs/ishlar/PRM-RUXSATLAR.md` C.2'da
 * tasvirlangan mexanizm — Nest'ning O'Z `Reflect.getMetadata` ustunlik
 * qoidasidan (metod ustun, bo'lmasa klass — `RolesGuard`/`roles.guard.ts:17`
 * bilan AYNAN BIR XIL mantiq) foydalanadi, ikkinchi mustaqil mantiq
 * YOZILMAYDI.
 *
 * `*.e2e-spec.ts` EMAS — DB'ga ulanadi (`role_permissions`ni o'qish uchun),
 * lekin HTTP so'rov yubormaydi, shuning uchun tezkor (`npm test`
 * — unit svita — bilan birga yuguradi, `binokor_test`ga, `createTestDataSource()`
 * orqali — HECH QACHON `binokor_db`ga yozmaydi/ulanmaydi).
 */
import 'reflect-metadata';
import { MetadataScanner } from '@nestjs/core';
import { PATH_METADATA } from '@nestjs/common/constants';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { DataSource } from 'typeorm';
import { ROLES_KEY } from '../decorators/roles.decorator.js';
import { UserRole } from '../../database/entities/enums.js';
import { ROUTE_PERMISSION_MAP, type RoutePermissionEntry } from './route-permission-map.js';
import { createTestDataSource } from '../../../test/helpers/test-datasource.js';

/**
 * `@Roles` dekoratori QO'YILMAGAN endpoint — `roles.guard.ts:21` bo'yicha
 * BARCHA autentifikatsiyadan o'tgan rolga ochiq. Bu ro'yxat ATAYLAB
 * `SUPERADMIN`ni O'Z ICHIGA OLMAYDI: `docs/ishlar/PRM-RUXSATLAR.md`
 * B.1 jadvali (SUPERADMIN qo'shilishidan OLDIN yozilgan) "ochiq" kodlarni
 * aynan shu 4 rol bilan belgilagan — `role_permissions` seedi
 * (`28-permissions-model.sql`) ham SHU 4 rolni yozadi, SUPERADMINga emas
 * (A.4 — SUPERADMIN do'kon ichiga aralashmaydi, bu kodlar esa amalda
 * store-skopli emas bo'lsa ham, B.1 jadvalidagi ANIQ qarorga ergashiladi).
 */
const OPEN_TO_ALL_ROLES: UserRole[] = [UserRole.ADMIN, UserRole.MENEJER, UserRole.OMBORCHI, UserRole.SOTUVCHI];

const metadataScanner = new MetadataScanner();

/** `RolesGuard`/`roles.guard.ts:17` bilan BIR XIL ustunlik: metod ustun, bo'lmasa klass. */
function expectedRolesFor(entry: RoutePermissionEntry): UserRole[] {
  const handlerFn = (entry.controller.prototype as Record<string, unknown>)[entry.handler] as object;
  const methodRoles = Reflect.getMetadata(ROLES_KEY, handlerFn) as UserRole[] | undefined;
  const classRoles = Reflect.getMetadata(ROLES_KEY, entry.controller) as UserRole[] | undefined;
  const required = methodRoles ?? classRoles;
  if (!required || required.length === 0) return OPEN_TO_ALL_ROLES;
  return required;
}

/** Controllerning HAQIQIY HTTP handler metodlari (PATH_METADATA bor — constructor/yordamchi metodlar chetlanadi). */
function realHttpHandlers(controller: RoutePermissionEntry['controller']): string[] {
  const prototype = controller.prototype as object;
  return metadataScanner
    .getAllMethodNames(prototype)
    .filter((name) => Reflect.getMetadata(PATH_METADATA, (prototype as Record<string, unknown>)[name] as object) !== undefined);
}

describe('PRM-01 — role_permissions va @Roles() dekorator mos keladi (role-permissions-consistency)', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await createTestDataSource();
  });

  afterAll(async () => {
    await dataSource.destroy();
  });

  it('ROUTE_PERMISSION_MAP jami 70 qatordan iborat (78 endpoint - 8 auth self-service)', () => {
    expect(ROUTE_PERMISSION_MAP).toHaveLength(70);
  });

  it.each(ROUTE_PERMISSION_MAP)(
    '$code ($#) — DB rollari @Roles() dekoratoriga mos',
    async (entry) => {
      const expected = expectedRolesFor(entry).slice().sort();
      const rows: { role: UserRole }[] = await dataSource.query(
        'SELECT role FROM role_permissions WHERE permission_code = $1',
        [entry.code],
      );
      const actual = rows.map((r) => r.role).sort();

      expect(
        actual,
        `${entry.controller.name}.${entry.handler} (${entry.code}): kutilgan rollar ${JSON.stringify(expected)}, DB'da ${JSON.stringify(actual)}`,
      ).toEqual(expected);
    },
  );

  it("har bir controllerning HAR bir HAQIQIY HTTP handleri ROUTE_PERMISSION_MAP'da bor (unutilgan endpoint yo'q)", () => {
    const controllers = [...new Set(ROUTE_PERMISSION_MAP.map((e) => e.controller))];
    const missing: string[] = [];

    for (const controller of controllers) {
      const mapped = new Set(
        ROUTE_PERMISSION_MAP.filter((e) => e.controller === controller).map((e) => e.handler),
      );
      for (const handler of realHttpHandlers(controller)) {
        if (!mapped.has(handler)) missing.push(`${controller.name}.${handler}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("ROUTE_PERMISSION_MAP'dagi har bir yozuv haqiqiy mavjud controller/handlerga ishora qiladi (osilib qolgan yozuv yo'q)", () => {
    const dangling: string[] = [];
    for (const entry of ROUTE_PERMISSION_MAP) {
      const handlers = realHttpHandlers(entry.controller);
      if (!handlers.includes(entry.handler)) {
        dangling.push(`${entry.controller.name}.${entry.handler} (${entry.code})`);
      }
    }
    expect(dangling).toEqual([]);
  });

  it("49/50 ruxsat kodining har biri 'permissions' jadvalida mavjud", async () => {
    const uniqueCodes = [...new Set(ROUTE_PERMISSION_MAP.map((e) => e.code))];
    const rows: { code: string }[] = await dataSource.query('SELECT code FROM permissions');
    const dbCodes = new Set(rows.map((r) => r.code));
    const missing = uniqueCodes.filter((c) => !dbCodes.has(c));
    expect(missing).toEqual([]);
  });

  it("platform.* (SUPERADMIN-only) kodlar role_permissions'da FAQAT SUPERADMIN qatoriga yozilgan", async () => {
    const platformCodes = ['platform.stores.manage', 'platform.users.manage', 'platform.permissions.manage', 'platform.audit.read'];
    for (const code of platformCodes) {
      const rows: { role: UserRole }[] = await dataSource.query(
        'SELECT role FROM role_permissions WHERE permission_code = $1',
        [code],
      );
      expect(rows.map((r) => r.role)).toEqual([UserRole.SUPERADMIN]);
    }
  });
});
