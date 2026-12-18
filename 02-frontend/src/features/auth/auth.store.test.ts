/**
 * PRM — the stored user must carry the effective permissions from
 * `GET /auth/me`, and any 403 must refresh them. Runs against the real axios
 * instance (interceptors included) with a fake adapter instead of the network.
 */
import { AxiosError, type AxiosAdapter } from 'axios';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, deleteItem, getItem, getList, postItem, tokenStore } from '@/shared/lib/api';
import { useToastStore } from '@/shared/ui/toast.store';
import type { User } from '@/shared/types/domain';
import { queryClient } from '@/app/queryClient';
import { can, refreshUser, useAuth } from './auth.store';

const BASE_USER: User = {
  id: 4, full_name: 'Karimova Nilufar', email: 'sotuvchi@binokor.uz', role: 'SOTUVCHI',
  phone: null, is_active: true, created_at: '', updated_at: '',
};
const ME: User = { ...BASE_USER, permissions: ['orders.read'] };
const SESSION = { access_token: 'access-1', refresh_token: 'refresh-1', user: BASE_USER };

interface Reply { status: number; data: unknown }

const ok = (data: unknown): Reply => ({ status: 200, data: { data } });
const forbidden = (): Reply => ({ status: 403, data: { statusCode: 403, message: 'Forbidden', error: 'Forbidden' } });

let calls: string[] = [];
let routes: Record<string, () => Reply | Promise<Reply>> = {};
const originalAdapter = api.defaults.adapter;

const fakeAdapter: AxiosAdapter = async (config) => {
  const key = `${config.method} ${config.url}`;
  calls.push(key);
  const reply = await (routes[key]?.() ?? { status: 404, data: {} });
  const response = { data: reply.data, status: reply.status, statusText: '', headers: {}, config };
  if (reply.status >= 400) throw new AxiosError('request failed', 'ERR_BAD_REQUEST', config, undefined, response);
  return response;
};

const meCalls = () => calls.filter((c) => c === 'get /auth/me').length;

/** Lets every pending request and promise callback run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}

function signIn(permissions: string[]) {
  tokenStore.set('access-1', 'refresh-1');
  useAuth.setState({ user: { ...BASE_USER, permissions }, initialized: true });
}

beforeEach(async () => {
  api.defaults.adapter = fakeAdapter;
  routes = {
    'post /auth/logout': () => ok({ success: true }),
    'get /auth/me': () => ok(ME),
  };
  // Also resets the refresh throttle between tests.
  await useAuth.getState().logout();
  useToastStore.setState({ items: [] });
  calls = [];
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(() => {
  api.defaults.adapter = originalAdapter;
});

describe('logout', () => {
  it('clears the query cache so the next account never sees the previous account data', async () => {
    signIn(['orders.read']);
    queryClient.setQueryData(['orders', 'list'], { data: [{ id: 1 }] });
    expect(queryClient.getQueryData(['orders', 'list'])).toBeDefined();

    await useAuth.getState().logout();

    expect(queryClient.getQueryData(['orders', 'list'])).toBeUndefined();
    expect(useAuth.getState().user).toBeNull();
  });
});

describe('refreshUser', () => {
  it('reloads /auth/me into the store (e.g. after a payment lifts the restriction)', async () => {
    signIn(['orders.read']);
    routes['get /auth/me'] = () => ok({ ...ME, store_restricted: false });
    useAuth.setState({ user: { ...ME, store_restricted: true } });

    await refreshUser();

    expect(useAuth.getState().user?.store_restricted).toBe(false);
  });
});

describe('can()', () => {
  it('is false without a user or without a permissions list', () => {
    expect(can(null, 'orders.read')).toBe(false);
    expect(can(BASE_USER, 'orders.read')).toBe(false);
  });

  it('follows the effective list, not the role', () => {
    expect(can(ME, 'orders.read')).toBe(true);
    expect(can({ ...ME, role: 'ADMIN' }, 'users.manage')).toBe(false);
    expect(can({ ...ME, permissions: ['reports.sales'] }, 'reports.sales')).toBe(true);
  });
});

describe('session start loads /auth/me', () => {
  it('login stores the user only once permissions are known', async () => {
    const me = deferred<Reply>();
    routes['post /auth/login'] = () => ok(SESSION);
    routes['get /auth/me'] = () => me.promise;

    const pending = useAuth.getState().login('sotuvchi@binokor.uz', 'x');
    await vi.waitFor(() => expect(meCalls()).toBe(1));
    expect(useAuth.getState().user).toBeNull();

    me.resolve(ok(ME));
    await expect(pending).resolves.toEqual({ status: 'ok' });
    expect(useAuth.getState().user).toEqual(ME);
    expect(tokenStore.get()).toBe('access-1');
  });

  it('login fails cleanly when /auth/me fails', async () => {
    routes['post /auth/login'] = () => ok(SESSION);
    routes['get /auth/me'] = () => ({ status: 500, data: {} });

    await expect(useAuth.getState().login('sotuvchi@binokor.uz', 'x')).rejects.toThrow();
    expect(useAuth.getState().user).toBeNull();
    expect(tokenStore.get()).toBeNull();
  });

  it('select-store loads permissions', async () => {
    routes['post /auth/select-store'] = () => ok(SESSION);
    await useAuth.getState().selectStore('pre-auth', 1);
    expect(useAuth.getState().user?.permissions).toEqual(['orders.read']);
  });

  it('register loads permissions', async () => {
    routes['post /auth/register'] = () => ok(SESSION);
    await useAuth.getState().register({ full_name: 'A', email: 'a@b.uz', password: '123456' });
    expect(useAuth.getState().user?.permissions).toEqual(['orders.read']);
  });

  it('pending registration does not call /auth/me', async () => {
    routes['post /auth/register'] = () => ok({ pending: true, message: 'Kuting', user: BASE_USER });
    await useAuth.getState().register({ full_name: 'A', email: 'a@b.uz', password: '123456' });
    expect(meCalls()).toBe(0);
    expect(useAuth.getState().user).toBeNull();
  });

  it('restore loads permissions', async () => {
    tokenStore.set('access-1', 'refresh-1');
    await useAuth.getState().restore();
    expect(useAuth.getState().user?.permissions).toEqual(['orders.read']);
  });

  it('a profile update does not wipe permissions', () => {
    signIn(['orders.read']);
    useAuth.getState().setUser({ ...BASE_USER, full_name: 'Yangi Ism' });
    expect(useAuth.getState().user?.full_name).toBe('Yangi Ism');
    expect(useAuth.getState().user?.permissions).toEqual(['orders.read']);
  });
});

describe('window focus refreshes permissions', () => {
  const focus = () => window.dispatchEvent(new Event('focus'));

  it('picks up a new grant without any 403', async () => {
    signIn([]);
    focus();
    await settle();
    expect(can(useAuth.getState().user, 'orders.read')).toBe(true);
  });

  it('repeated focus events share the throttle', async () => {
    signIn([]);
    focus();
    focus();
    await settle();
    focus();
    await settle();
    expect(meCalls()).toBe(1);
  });

  it('does nothing when nobody is signed in', async () => {
    focus();
    await settle();
    expect(meCalls()).toBe(0);
  });
});

describe('403 refreshes permissions', () => {
  beforeEach(() => {
    routes['get /orders'] = forbidden;
  });

  it('reloads /auth/me and tells the user when permissions changed', async () => {
    signIn(['orders.read', 'orders.create']);

    await expect(getList('/orders')).rejects.toThrow();
    await vi.waitFor(() => expect(useAuth.getState().user?.permissions).toEqual(['orders.read']));

    expect(meCalls()).toBe(1);
    expect(useToastStore.getState().items.map((t) => t.title).join()).toContain("Ruxsatlaringiz o'zgardi");
  });

  it('works for write requests too', async () => {
    signIn(['orders.read', 'categories.manage']);
    routes['delete /categories/1'] = forbidden;
    routes['post /orders'] = forbidden;

    await expect(deleteItem('/categories/1')).rejects.toThrow();
    await vi.waitFor(() => expect(useAuth.getState().user?.permissions).toEqual(['orders.read']));
    expect(meCalls()).toBe(1);
  });

  it('parallel 403s share one /auth/me request', async () => {
    signIn(['orders.read']);
    const me = deferred<Reply>();
    routes['get /auth/me'] = () => me.promise;

    await Promise.allSettled([getList('/orders'), getList('/orders'), getList('/orders')]);
    await settle();
    expect(meCalls()).toBe(1);
    me.resolve(ok(ME));
  });

  it('repeated 403s do not storm /auth/me, but a later one refreshes again', async () => {
    const start = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(start);
    signIn(['orders.read']);

    await expect(getList('/orders')).rejects.toThrow();
    await settle();
    await expect(getList('/orders')).rejects.toThrow();
    await settle();
    expect(meCalls()).toBe(1);

    clock.mockReturnValue(start + 60_000);
    await expect(getList('/orders')).rejects.toThrow();
    await settle();
    expect(meCalls()).toBe(2);
  });

  it('keeps the same user object and stays quiet when nothing changed', async () => {
    signIn(['orders.read']);
    const before = useAuth.getState().user;

    await expect(getList('/orders')).rejects.toThrow();
    await vi.waitFor(() => expect(meCalls()).toBe(1));
    await settle();

    expect(useAuth.getState().user).toBe(before);
    expect(useToastStore.getState().items).toHaveLength(0);
  });

  it('a 403 from /auth/me itself does not loop', async () => {
    signIn(['orders.read']);
    routes['get /auth/me'] = forbidden;

    await expect(getList('/orders')).rejects.toThrow();
    await settle();
    await settle();

    expect(meCalls()).toBe(1);
    expect(useAuth.getState().user?.permissions).toEqual(['orders.read']);
  });

  it('ignores 403 from /auth/ endpoints (blocked login)', async () => {
    signIn(['orders.read']);
    routes['post /auth/login'] = forbidden;

    await expect(postItem('/auth/login', {})).rejects.toThrow();
    await settle();
    expect(meCalls()).toBe(0);
  });

  it('does nothing when nobody is signed in', async () => {
    await expect(getItem('/orders')).rejects.toThrow();
    await settle();
    expect(meCalls()).toBe(0);
  });

  it('does not bring the user back after a logout during the refresh', async () => {
    signIn(['orders.read']);
    const me = deferred<Reply>();
    routes['get /auth/me'] = () => me.promise;

    await expect(getList('/orders')).rejects.toThrow();
    await vi.waitFor(() => expect(meCalls()).toBe(1));
    await useAuth.getState().logout();
    me.resolve(ok(ME));
    await settle();

    expect(useAuth.getState().user).toBeNull();
  });
});
