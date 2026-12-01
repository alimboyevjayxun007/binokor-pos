/**
 * `UsersService` — limits on a `users.manage` holder who is not an ADMIN.
 * The permission can be granted to any role, so it must not become a way to
 * obtain or take over an ADMIN account. Fake repositories, no database.
 */
import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { FindOperator, type Repository } from 'typeorm';
import {
  Order, Payment, StockMovement, User, UserPermission, UserRole, UserStore,
} from '../../database/entities/index.js';
import { getTenantContext, type TenantContext } from '../../common/tenancy/tenant-context.js';
import type { AuthUser } from '../../common/index.js';
import { UsersService } from './users.service.js';

const ACTOR_ID = 1;
const TARGET_ID = 2;

interface TargetFacts {
  /** The target is also attached to another store. */
  otherStore?: boolean;
  /** Codes granted to the target in this store on top of the role. */
  grants?: string[];
}

function makeService(targetRole: UserRole, targetId: number = TARGET_ID, facts: TargetFacts = {}) {
  /** Tenant context of each "another store" lookup. */
  const otherStoreLookups: (TenantContext | undefined)[] = [];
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

  const userPermissions = {
    findBy: vi.fn(async () => (facts.grants ?? []).map((permission_code) => ({ permission_code }))),
  } as unknown as Repository<UserPermission>;

  const service = new UsersService(
    users,
    noHistory as unknown as Repository<Order>,
    noHistory as unknown as Repository<StockMovement>,
    noHistory as unknown as Repository<Payment>,
    userStores,
    userPermissions,
  );
  return { service, save, remove, otherStoreLookups };
}

function actor(role: UserRole): AuthUser {
  return { id: ACTOR_ID, email: 'actor@binokor.uz', role, storeId: 1, permissions: ['users.manage'] };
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

  describe('ADMIN actor keeps full control', () => {
    const admin = actor(UserRole.ADMIN);

    it('may create an ADMIN and promote a user to ADMIN', async () => {
      const { service, save } = makeService(UserRole.SOTUVCHI);
      await service.create(createDto(UserRole.ADMIN), admin);
      await service.update(TARGET_ID, { role: UserRole.ADMIN }, admin);
      expect(save).toHaveBeenCalledTimes(2);
    });

    it('may update and delete another ADMIN account', async () => {
      const { service, save, remove } = makeService(UserRole.ADMIN);
      await service.update(TARGET_ID, { password: 'Yangi123!', is_active: false }, admin);
      await service.remove(TARGET_ID, admin);
      expect(save).toHaveBeenCalledOnce();
      expect(remove).toHaveBeenCalledOnce();
    });

    it('may manage a multi-store account with extra grants', async () => {
      const { service, save, remove } = makeService(UserRole.SOTUVCHI, TARGET_ID, {
        otherStore: true, grants: ['audit_logs.read'],
      });
      await service.update(TARGET_ID, { password: 'Yangi123!' }, admin);
      await service.remove(TARGET_ID, admin);
      expect(save).toHaveBeenCalledOnce();
      expect(remove).toHaveBeenCalledOnce();
    });

    it('may change their own role', async () => {
      const { service, save } = makeService(UserRole.ADMIN, ACTOR_ID);
      await service.update(ACTOR_ID, { role: UserRole.MENEJER }, admin);
      expect(save).toHaveBeenCalledOnce();
    });
  });
});
