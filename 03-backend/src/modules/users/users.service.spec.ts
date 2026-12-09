/**
 * `UsersService` — limits on a `users.manage` holder who is not an ADMIN.
 * The permission can be granted to any role, so it must not become a way to
 * obtain or take over an ADMIN account. Fake repositories, no database.
 */
import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { FindOperator, type Repository } from 'typeorm';
import {
  Order, Payment, RolePermission, StockMovement, User, UserPermission, UserRole, UserStore,
} from '../../database/entities/index.js';
import { DEFAULT_ROLE_MATRIX } from '../../common/permissions/default-role-matrix.js';
import { getTenantContext, type TenantContext } from '../../common/tenancy/tenant-context.js';
import type { AuthUser } from '../../common/index.js';
import type { QueryUserDto } from './dto/query-user.dto.js';
import { UsersService } from './users.service.js';

const ACTOR_ID = 1;
const TARGET_ID = 2;

interface TargetFacts {
  /** The target is also attached to another store. */
  otherStore?: boolean;
  /** Codes granted to the target in this store on top of the role. */
  grants?: string[];
  /** Codes revoked from the target in this store. */
  denies?: string[];
  /** Rows `findAll` returns; the target is always among the accounts it can read. */
  listRows?: User[];
}

/** Default codes of a role, as `role_permissions` holds them. */
function roleDefaults(role: UserRole): string[] {
  return Object.entries(DEFAULT_ROLE_MATRIX)
    .filter(([, roles]) => roles.includes(role))
    .map(([code]) => code);
}

function makeService(targetRole: UserRole, targetId: number = TARGET_ID, facts: TargetFacts = {}) {
  /** Tenant context of each "another store" lookup. */
  const otherStoreLookups: (TenantContext | undefined)[] = [];
  /** Tenant context of each lookup of all overrides of the target. */
  const overrideLookups: (TenantContext | undefined)[] = [];
  const target = { id: targetId, email: 'target@binokor.uz', role: targetRole, full_name: 'Target' } as User;
  const save = vi.fn(async (data: Partial<User>) => ({ id: targetId, ...data }));
  const remove = vi.fn(async () => undefined);
  const users = {
    findOne: vi.fn(async ({ where }: { where: { id?: number; email?: string } }) =>
      where.id !== undefined ? target : null,
    ),
    create: vi.fn((data: Partial<User>) => data),
    save,
    remove,
    createQueryBuilder: vi.fn(() => {
      const rows = facts.listRows ?? [target];
      const qb: Record<string, unknown> = { expressionMap: { orderBys: {} } };
      for (const name of ['innerJoin', 'andWhere', 'orderBy', 'addOrderBy', 'skip', 'take']) qb[name] = () => qb;
      qb.getManyAndCount = async () => [rows, rows.length];
      return qb;
    }),
  } as unknown as Repository<User>;
  const noHistory = { existsBy: vi.fn(async () => false) };
  const userStores = {
    // A plain `store_id` asks "is the target in my store"; an operator asks about other stores.
    existsBy: vi.fn(async ({ store_id }: { store_id: unknown }) => {
      if (!(store_id instanceof FindOperator)) return true;
      otherStoreLookups.push(getTenantContext());
      return facts.otherStore ?? false;
    }),
    create: vi.fn((data: Partial<UserStore>) => data),
    save: vi.fn(async (data: Partial<UserStore>) => data),
  } as unknown as Repository<UserStore>;

  const overrides = [
    ...(facts.grants ?? []).map((permission_code) => ({ permission_code, granted: true })),
    ...(facts.denies ?? []).map((permission_code) => ({ permission_code, granted: false })),
  ];
  const userPermissions = {
    findBy: vi.fn(async ({ granted }: { granted?: boolean }) => {
      if (granted === undefined) overrideLookups.push(getTenantContext());
      return overrides.filter((row) => granted === undefined || row.granted === granted);
    }),
  } as unknown as Repository<UserPermission>;
  const rolePermissions = {
    find: vi.fn(async ({ where }: { where: { role: UserRole } }) =>
      roleDefaults(where.role).map((permission_code) => ({ role: where.role, permission_code })),
    ),
  } as unknown as Repository<RolePermission>;

  const service = new UsersService(
    users,
    noHistory as unknown as Repository<Order>,
    noHistory as unknown as Repository<StockMovement>,
    noHistory as unknown as Repository<Payment>,
    userStores,
    userPermissions,
    rolePermissions,
  );
  return { service, save, remove, otherStoreLookups, overrideLookups };
}

function actor(role: UserRole): AuthUser {
  return { id: ACTOR_ID, email: 'actor@binokor.uz', role, storeId: 1, permissions: ['users.manage'] };
}

/** An ADMIN holding exactly the ADMIN defaults, minus `revoked`. */
function admin(...revoked: string[]): AuthUser {
  const permissions = roleDefaults(UserRole.ADMIN).filter((code) => !revoked.includes(code));
  return { ...actor(UserRole.ADMIN), permissions };
}

function createDto(role: UserRole) {
  return { full_name: 'Yangi', email: 'new@binokor.uz', password: 'Parol123!', role };
}

const NON_ADMINS = [UserRole.MENEJER, UserRole.OMBORCHI, UserRole.SOTUVCHI];
/** The only roles a non-ADMIN holder may create, assign and manage. */
const STAFF = [UserRole.OMBORCHI, UserRole.SOTUVCHI];

describe('UsersService — non-ADMIN holder of users.manage', () => {
  describe.each(NON_ADMINS)('actor role %s', (role) => {
    it('cannot create an ADMIN', async () => {
      const { service, save } = makeService(UserRole.SOTUVCHI);
      await expect(service.create(createDto(UserRole.ADMIN), actor(role))).rejects.toBeInstanceOf(ForbiddenException);
      expect(save).not.toHaveBeenCalled();
    });

    it("cannot change another user's role to ADMIN", async () => {
      const { service, save } = makeService(UserRole.SOTUVCHI);
      await expect(service.update(TARGET_ID, { role: UserRole.ADMIN }, actor(role))).rejects.toBeInstanceOf(ForbiddenException);
      expect(save).not.toHaveBeenCalled();
    });

    it.each([
      ['password', { password: 'Yangi123!' }],
      ['status', { is_active: false }],
      ['email', { email: 'boshqa@binokor.uz' }],
      ['role', { role: UserRole.SOTUVCHI }],
      ['name', { full_name: 'Boshqa' }],
    ])('cannot update the %s of an ADMIN account', async (_field, dto) => {
      const { service, save } = makeService(UserRole.ADMIN);
      await expect(service.update(TARGET_ID, dto, actor(role))).rejects.toBeInstanceOf(ForbiddenException);
      expect(save).not.toHaveBeenCalled();
    });

    it('cannot delete an ADMIN account', async () => {
      const { service, remove } = makeService(UserRole.ADMIN);
      await expect(service.remove(TARGET_ID, actor(role))).rejects.toBeInstanceOf(ForbiddenException);
      expect(remove).not.toHaveBeenCalled();
    });

    it('cannot update or delete a SUPERADMIN account that is still linked to the store', async () => {
      const { service, save, remove } = makeService(UserRole.SUPERADMIN);
      await expect(service.update(TARGET_ID, { password: 'Yangi123!' }, actor(role))).rejects.toBeInstanceOf(ForbiddenException);
      await expect(service.remove(TARGET_ID, actor(role))).rejects.toBeInstanceOf(ForbiddenException);
      expect(save).not.toHaveBeenCalled();
      expect(remove).not.toHaveBeenCalled();
    });

    it('cannot change their own role', async () => {
      const { service, save } = makeService(role, ACTOR_ID);
      const otherRole = role === UserRole.MENEJER ? UserRole.SOTUVCHI : UserRole.MENEJER;
      await expect(service.update(ACTOR_ID, { role: otherRole }, actor(role))).rejects.toBeInstanceOf(ForbiddenException);
      expect(save).not.toHaveBeenCalled();
    });

    it('cannot create a MENEJER or promote a user to MENEJER', async () => {
      const { service, save } = makeService(UserRole.SOTUVCHI);
      await expect(service.create(createDto(UserRole.MENEJER), actor(role))).rejects.toBeInstanceOf(ForbiddenException);
      await expect(service.update(TARGET_ID, { role: UserRole.MENEJER }, actor(role))).rejects.toBeInstanceOf(ForbiddenException);
      expect(save).not.toHaveBeenCalled();
    });

    it('cannot reset the password of or delete a MENEJER account', async () => {
      const { service, save, remove } = makeService(UserRole.MENEJER);
      await expect(service.update(TARGET_ID, { password: 'Yangi123!' }, actor(role))).rejects.toBeInstanceOf(ForbiddenException);
      await expect(service.remove(TARGET_ID, actor(role))).rejects.toBeInstanceOf(ForbiddenException);
      expect(save).not.toHaveBeenCalled();
      expect(remove).not.toHaveBeenCalled();
    });

    it('cannot update or delete an account that is also attached to another store', async () => {
      const { service, save, remove, otherStoreLookups } = makeService(UserRole.SOTUVCHI, TARGET_ID, { otherStore: true });
      await expect(service.update(TARGET_ID, { password: 'Yangi123!' }, actor(role))).rejects.toBeInstanceOf(ForbiddenException);
      await expect(service.remove(TARGET_ID, actor(role))).rejects.toBeInstanceOf(ForbiddenException);
      expect(save).not.toHaveBeenCalled();
      expect(remove).not.toHaveBeenCalled();
      // `user_stores` is under RLS: without the bypass the other store is invisible.
      expect(otherStoreLookups).toEqual([{ storeId: null, bypass: true }, { storeId: null, bypass: true }]);
    });

    it('cannot update or delete an account holding a grant the actor lacks', async () => {
      const { service, save, remove } = makeService(UserRole.SOTUVCHI, TARGET_ID, { grants: ['audit_logs.read'] });
      await expect(service.update(TARGET_ID, { password: 'Yangi123!' }, actor(role))).rejects.toBeInstanceOf(ForbiddenException);
      await expect(service.remove(TARGET_ID, actor(role))).rejects.toBeInstanceOf(ForbiddenException);
      expect(save).not.toHaveBeenCalled();
      expect(remove).not.toHaveBeenCalled();
    });

    it('may manage an account whose grants the actor also holds', async () => {
      const { service, save } = makeService(UserRole.SOTUVCHI, TARGET_ID, { grants: ['users.manage'] });
      await service.update(TARGET_ID, { password: 'Yangi123!' }, actor(role));
      expect(save).toHaveBeenCalledOnce();
    });

    it('may create, update and delete warehouse and sales accounts', async () => {
      const { service, save, remove } = makeService(UserRole.SOTUVCHI);
      await service.create(createDto(UserRole.OMBORCHI), actor(role));
      await service.update(TARGET_ID, { role: UserRole.OMBORCHI, is_active: false }, actor(role));
      await service.remove(TARGET_ID, actor(role));
      expect(save).toHaveBeenCalledTimes(2);
      expect(remove).toHaveBeenCalledOnce();
    });
  });

  describe.each(STAFF)('own account of a %s holder', (role) => {
    it('may be edited when the role stays the same', async () => {
      const { service, save } = makeService(role, ACTOR_ID, { otherStore: true, grants: ['audit_logs.read'] });
      await service.update(ACTOR_ID, { full_name: 'Yangi ism', role }, actor(role));
      expect(save).toHaveBeenCalledOnce();
    });
  });

  describe('ADMIN actor without overrides keeps full control', () => {

    it('may create an ADMIN and promote a user to ADMIN', async () => {
      const { service, save } = makeService(UserRole.SOTUVCHI);
      await service.create(createDto(UserRole.ADMIN), admin());
      await service.update(TARGET_ID, { role: UserRole.ADMIN }, admin());
      expect(save).toHaveBeenCalledTimes(2);
    });

    it('may update and delete another ADMIN account', async () => {
      const { service, save, remove } = makeService(UserRole.ADMIN);
      await service.update(TARGET_ID, { password: 'Yangi123!', is_active: false }, admin());
      await service.remove(TARGET_ID, admin());
      expect(save).toHaveBeenCalledOnce();
      expect(remove).toHaveBeenCalledOnce();
    });

    it('cannot update or delete an account that is also attached to another store', async () => {
      const { service, save, remove, otherStoreLookups } = makeService(UserRole.SOTUVCHI, TARGET_ID, { otherStore: true });
      await expect(service.update(TARGET_ID, { password: 'Yangi123!' }, admin())).rejects.toBeInstanceOf(ForbiddenException);
      await expect(service.remove(TARGET_ID, admin())).rejects.toBeInstanceOf(ForbiddenException);
      expect(save).not.toHaveBeenCalled();
      expect(remove).not.toHaveBeenCalled();
      // `user_stores` is under RLS: without the bypass the other store is invisible.
      expect(otherStoreLookups).toEqual([{ storeId: null, bypass: true }, { storeId: null, bypass: true }]);
    });

    it('may manage a single-store account whose grants it also holds', async () => {
      const { service, save, remove } = makeService(UserRole.SOTUVCHI, TARGET_ID, { grants: ['audit_logs.read'] });
      await service.update(TARGET_ID, { password: 'Yangi123!' }, admin());
      await service.remove(TARGET_ID, admin());
      expect(save).toHaveBeenCalledOnce();
      expect(remove).toHaveBeenCalledOnce();
    });

    it('may change their own role', async () => {
      const { service, save } = makeService(UserRole.ADMIN, ACTOR_ID);
      await service.update(ACTOR_ID, { role: UserRole.MENEJER }, admin());
      expect(save).toHaveBeenCalledOnce();
    });
  });
});

describe('UsersService — ADMIN actor is bound by their own effective permissions', () => {
  const STORE_ROLES = [UserRole.ADMIN, UserRole.MENEJER, UserRole.OMBORCHI, UserRole.SOTUVCHI];

  it.each(STORE_ROLES)('an ADMIN without overrides may create and assign %s', async (role) => {
    const { service, save } = makeService(UserRole.SOTUVCHI);
    await service.create(createDto(role), admin());
    await service.update(TARGET_ID, { role }, admin());
    expect(save).toHaveBeenCalledTimes(2);
  });

  it.each(STORE_ROLES)('an ADMIN without overrides may update and delete a %s account', async (role) => {
    const { service, save, remove } = makeService(role);
    await service.update(TARGET_ID, { password: 'Yangi123!' }, admin());
    await service.remove(TARGET_ID, admin());
    expect(save).toHaveBeenCalledOnce();
    expect(remove).toHaveBeenCalledOnce();
  });

  it.each(['reports.sales', 'users.manage', 'cash_shifts.force_close', 'customers.read'])(
    'an ADMIN without %s cannot create an ADMIN or promote a user to ADMIN',
    async (code) => {
      const { service, save } = makeService(UserRole.SOTUVCHI);
      await expect(service.create(createDto(UserRole.ADMIN), admin(code))).rejects.toBeInstanceOf(ForbiddenException);
      await expect(service.update(TARGET_ID, { role: UserRole.ADMIN }, admin(code))).rejects.toBeInstanceOf(ForbiddenException);
      expect(save).not.toHaveBeenCalled();
    },
  );

  it('an ADMIN may still assign a role whose defaults they all hold', async () => {
    const { service, save } = makeService(UserRole.OMBORCHI);
    // `reports.sales` is a MENEJER default but not a SOTUVCHI one.
    await expect(service.create(createDto(UserRole.MENEJER), admin('reports.sales'))).rejects.toBeInstanceOf(ForbiddenException);
    await service.create(createDto(UserRole.SOTUVCHI), admin('reports.sales'));
    await service.update(TARGET_ID, { role: UserRole.SOTUVCHI }, admin('reports.sales'));
    expect(save).toHaveBeenCalledTimes(2);
  });

  it('the role check message is in Uzbek and names the missing rights', async () => {
    const { service } = makeService(UserRole.SOTUVCHI);
    await expect(service.create(createDto(UserRole.ADMIN), admin('reports.sales'))).rejects.toThrow(/ruxsat/);
  });

  it('an ADMIN cannot update or delete a SUPERADMIN account still linked to the store', async () => {
    const { service, save, remove } = makeService(UserRole.SUPERADMIN);
    await expect(service.update(TARGET_ID, { password: 'Yangi123!' }, admin())).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.update(TARGET_ID, { full_name: 'Boshqa' }, admin())).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.remove(TARGET_ID, admin())).rejects.toBeInstanceOf(ForbiddenException);
    expect(save).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it('an ADMIN missing a code cannot update or delete an account that holds it by default', async () => {
    const { service, save, remove } = makeService(UserRole.MENEJER);
    await expect(service.update(TARGET_ID, { password: 'Yangi123!' }, admin('reports.sales'))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.remove(TARGET_ID, admin('reports.sales'))).rejects.toBeInstanceOf(ForbiddenException);
    expect(save).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it('an ADMIN missing a code may manage an account whose same code is denied', async () => {
    const { service, save, remove, overrideLookups } = makeService(UserRole.MENEJER, TARGET_ID, { denies: ['reports.sales'] });
    await service.update(TARGET_ID, { password: 'Yangi123!' }, admin('reports.sales'));
    await service.remove(TARGET_ID, admin('reports.sales'));
    expect(save).toHaveBeenCalledOnce();
    expect(remove).toHaveBeenCalledOnce();
    // `user_permissions` is under RLS: the overrides are read with the explicit bypass.
    expect(overrideLookups).toEqual([{ storeId: null, bypass: true }, { storeId: null, bypass: true }]);
  });

  it('an ADMIN cannot update or delete an account holding a grant the ADMIN lacks', async () => {
    const { service, save, remove } = makeService(UserRole.SOTUVCHI, TARGET_ID, { grants: ['reports.sales'] });
    await expect(service.update(TARGET_ID, { full_name: 'Boshqa' }, admin('reports.sales'))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.remove(TARGET_ID, admin('reports.sales'))).rejects.toBeInstanceOf(ForbiddenException);
    expect(save).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it('an ADMIN with a revoked code may still edit their own account when the role stays', async () => {
    const { service, save } = makeService(UserRole.ADMIN, ACTOR_ID);
    await service.update(ACTOR_ID, { full_name: 'Yangi ism', role: UserRole.ADMIN, password: 'Yangi123!' }, admin('reports.sales'));
    expect(save).toHaveBeenCalledOnce();
  });
});

describe('UsersService.findAll — manageable flag', () => {
  const dto = { skip: 0, limit: 20 } as QueryUserDto;

  it('marks an account the actor may edit as manageable', async () => {
    const { service } = makeService(UserRole.SOTUVCHI);
    const { data } = await service.findAll(dto, admin());
    expect(data.map((row) => row.manageable)).toEqual([true]);
  });

  it('marks an account shared with another store as not manageable for an ADMIN', async () => {
    const { service } = makeService(UserRole.SOTUVCHI, TARGET_ID, { otherStore: true });
    const { data } = await service.findAll(dto, admin());
    expect(data.map((row) => row.manageable)).toEqual([false]);
  });

  it('marks a MENEJER account as not manageable for a non-ADMIN holder of users.manage', async () => {
    const { service } = makeService(UserRole.MENEJER);
    const { data } = await service.findAll(dto, actor(UserRole.SOTUVCHI));
    expect(data.map((row) => row.manageable)).toEqual([false]);
  });
});
