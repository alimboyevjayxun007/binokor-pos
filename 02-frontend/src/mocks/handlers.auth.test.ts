/**
 * The mock API follows the backend auth contract: only `GET /auth/me` returns
 * the effective permissions, defaulting to the role matrix.
 */
import axios from 'axios';
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEMO_PASSWORD } from './db';
import { handlers } from './handlers';
import { rolePermissions } from './permissions';
import type { AuthResponse, User, UserRole } from '@/shared/types/domain';

const server = setupServer(...handlers);
const client = axios.create({ baseURL: `${window.location.origin}/api/v1` });

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());

describe('mock /auth/me', () => {
  it.each<[string, UserRole]>([
    ['admin@binokor.uz', 'ADMIN'],
    ['menejer@binokor.uz', 'MENEJER'],
    ['omborchi@binokor.uz', 'OMBORCHI'],
    ['sotuvchi@binokor.uz', 'SOTUVCHI'],
  ])('returns the default permissions of %s', async (email, role) => {
    const login = await client.post<{ data: AuthResponse }>('/auth/login', { email, password: DEMO_PASSWORD });
    expect(login.data.data.user).not.toHaveProperty('permissions');

    const me = await client.get<{ data: User }>('/auth/me', {
      headers: { Authorization: `Bearer ${login.data.data.access_token}` },
    });
    expect(me.data.data.role).toBe(role);
    expect(me.data.data.permissions).toEqual(rolePermissions(role));
  });
});
