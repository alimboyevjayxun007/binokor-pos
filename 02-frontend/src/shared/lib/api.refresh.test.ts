/** Review finding: a page reload (`GET /auth/me`) must refresh an expired access token. */
import axios, { AxiosError, type AxiosAdapter } from 'axios';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { api, tokenStore } from './api';

let calls: string[] = [];
const original = api.defaults.adapter;
const originalAxios = axios.defaults.adapter;

function install(meFirstReply: number) {
  let meCount = 0;
  const adapter: AxiosAdapter = async (config) => {
    const key = `${config.method} ${config.url}`;
    calls.push(key);
    const reply = (status: number, data: unknown) => {
      const response = { data, status, statusText: '', headers: {}, config };
      if (status >= 400) throw new AxiosError('failed', 'ERR_BAD_REQUEST', config, undefined, response);
      return response;
    };
    if (key === 'post /auth/refresh' || config.url?.endsWith('/auth/refresh')) {
      return reply(200, { data: { access_token: 'new-access', refresh_token: 'new-refresh' } });
    }
    if (key === 'get /auth/me') {
      meCount += 1;
      return meCount === 1 ? reply(meFirstReply, {}) : reply(200, { data: { id: 1 } });
    }
    if (key === 'post /auth/login') return reply(401, { message: "Email yoki parol noto'g'ri" });
    return reply(404, {});
  };
  api.defaults.adapter = adapter;
  axios.defaults.adapter = adapter; // the refresh call uses a bare axios instance
}

beforeEach(() => {
  calls = [];
  tokenStore.set('old-access', 'refresh-1');
});
afterEach(() => {
  api.defaults.adapter = original;
  axios.defaults.adapter = originalAxios;
  tokenStore.clear();
});

describe('401 handling on /auth/', () => {
  it('refreshes the token and retries GET /auth/me', async () => {
    install(401);
    const res = await api.get('/auth/me');
    expect(res.status).toBe(200);
    expect(tokenStore.get()).toBe('new-access');
    expect(calls.filter((c) => c === 'get /auth/me')).toHaveLength(2);
  });

  it('does not try to refresh a failed login', async () => {
    install(401);
    await expect(api.post('/auth/login', {})).rejects.toBeDefined();
    expect(calls).toEqual(['post /auth/login']);
    expect(tokenStore.get()).toBe('old-access');
  });
});
