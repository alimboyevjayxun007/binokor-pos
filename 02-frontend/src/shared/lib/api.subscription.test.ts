/** ADR-15/16 — the HTTP client reacts to 402 SUBSCRIPTION_REQUIRED and shows the 409 limit message. */
import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, apiErrorMessage } from './api';
import { onSubscriptionRequired } from './subscriptionRequired';

function failWith(status: number, data: Record<string, unknown>) {
  api.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
    throw new AxiosError('failed', String(status), config, null, {
      status, data, statusText: '', headers: {}, config,
    });
  };
}

afterEach(() => {
  onSubscriptionRequired(null);
});

describe('402 SUBSCRIPTION_REQUIRED', () => {
  const listener = vi.fn();

  it('notifies the app for a normal store request', async () => {
    listener.mockClear();
    onSubscriptionRequired(listener);
    failWith(402, { statusCode: 402, message: 'Obuna', code: 'SUBSCRIPTION_REQUIRED' });
    await expect(api.get('/products')).rejects.toBeDefined();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it.each(['/subscription', '/subscription/invoices', '/auth/me'])('does not notify for %s (no redirect loop)', async (url) => {
    listener.mockClear();
    onSubscriptionRequired(listener);
    failWith(402, { statusCode: 402, message: 'Obuna', code: 'SUBSCRIPTION_REQUIRED' });
    await expect(api.get(url)).rejects.toBeDefined();
    expect(listener).not.toHaveBeenCalled();
  });

  it('ignores a 402 with another code', async () => {
    listener.mockClear();
    onSubscriptionRequired(listener);
    failWith(402, { statusCode: 402, message: "Boshqa" , code: 'OTHER' });
    await expect(api.get('/products')).rejects.toBeDefined();
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('error messages', () => {
  it('409 TARIFF_LIMIT_REACHED shows the server message', async () => {
    failWith(409, { statusCode: 409, message: "Foydalanuvchilar limiti (10) to'ldi", code: 'TARIFF_LIMIT_REACHED' });
    const error = await api.post('/users', {}).catch((e: unknown) => e);
    expect(apiErrorMessage(error)).toBe("Foydalanuvchilar limiti (10) to'ldi");
  });

  it('409 TARIFF_LIMIT_REACHED without a message falls back to a tariff hint', async () => {
    failWith(409, { statusCode: 409, message: '', code: 'TARIFF_LIMIT_REACHED' });
    const error = await api.post('/users', {}).catch((e: unknown) => e);
    expect(apiErrorMessage(error)).toBe("Tarif limiti to'ldi. Davom etish uchun tarifni yangilang.");
  });

  it('402 without a message says the subscription has ended', async () => {
    failWith(402, { statusCode: 402, message: '', code: 'SUBSCRIPTION_REQUIRED' });
    const error = await api.get('/subscription').catch((e: unknown) => e);
    expect(apiErrorMessage(error)).toMatch(/Obuna muddati tugagan/);
  });
});
