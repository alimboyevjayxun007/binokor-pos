/** ADR-16 — Subscribe API client with an injected fake fetch (no network). */
import { BadGatewayException, BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import { paymeConfigFromEnv } from '../../config/configuration.js';
import { PaymeSettingsService } from './payme-settings.service.js';
import { PaymeSubscribeClient, type FetchLike } from './payme-subscribe.client.js';

function make(env: Record<string, string>, fetchImpl: FetchLike) {
  const cfg = paymeConfigFromEnv(env);
  const settings = new PaymeSettingsService({ get: () => cfg } as unknown as ConfigService);
  return new PaymeSubscribeClient(settings, fetchImpl);
}
const ENV = { PAYME_SUBSCRIBE_ID: 'SID', PAYME_SUBSCRIBE_KEY: 'SKEY' };
const ok = (result: unknown) => vi.fn<FetchLike>(async () => ({ ok: true, status: 200, json: async () => ({ result }) }));

describe('PaymeSubscribeClient', () => {
  it('cards.create sends the card with X-Auth = id only and returns the card', async () => {
    const fetchFn = ok({ card: { number: '860006******6311', expire: '0399', token: 'tok', recurrent: true, verify: false } });
    const card = await make(ENV, fetchFn).cardsCreate({ number: '8600069195406311', expire: '0399' });
    expect(card.token).toBe('tok');
    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe('https://checkout.test.paycom.uz/api');
    expect(init.headers['X-Auth']).toBe('SID');
    expect(JSON.parse(init.body)).toMatchObject({ method: 'cards.create', params: { card: { number: '8600069195406311', expire: '0399' } } });
  });

  it('receipts.* use X-Auth = id:key', async () => {
    const fetchFn = ok({ receipt: { _id: 'r1', state: 4 } });
    const client = make(ENV, fetchFn);
    expect(await client.receiptsCreate(100, 7)).toEqual({ receiptId: 'r1' });
    expect(await client.receiptsPay('r1', 'tok')).toEqual({ state: 4 });
    expect(fetchFn.mock.calls[0]![1].headers['X-Auth']).toBe('SID:SKEY');
    expect(JSON.parse(fetchFn.mock.calls[0]![1].body).params).toEqual({ amount: 100, account: { invoice_id: '7' } });
    expect(JSON.parse(fetchFn.mock.calls[1]![1].body).params).toEqual({ id: 'r1', token: 'tok' });
  });

  it('503 "Payme sozlanmagan" without Subscribe credentials, and never calls fetch', async () => {
    const fetchFn = ok({});
    await expect(make({}, fetchFn).cardsGetVerifyCode('t')).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('a Payme error becomes 400 PAYME_ERROR with the localized message, without leaking the card', async () => {
    const fetchFn = vi.fn<FetchLike>(async () => ({
      ok: true, status: 200,
      json: async () => ({ error: { code: -31300, message: { uz: 'Karta topilmadi', ru: 'x', en: 'y' } } }),
    }));
    const err = await make(ENV, fetchFn).cardsCreate({ number: '8600069195406311', expire: '0399' }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BadRequestException);
    const body = (err as BadRequestException).getResponse() as { message: string; code: string };
    expect(body).toMatchObject({ message: 'Karta topilmadi', code: 'PAYME_ERROR' });
    expect(JSON.stringify(body)).not.toContain('8600069195406311');
  });

  it('network failure and non-JSON answers become 502', async () => {
    const down = vi.fn<FetchLike>(async () => { throw new Error('ECONNRESET 8600069195406311'); });
    const err = await make(ENV, down).cardsVerify('t', '666666').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BadGatewayException);
    expect(JSON.stringify((err as BadGatewayException).getResponse())).not.toContain('8600069195406311');

    const junk = vi.fn<FetchLike>(async () => ({ ok: true, status: 200, json: async () => ({ foo: 1 }) }));
    await expect(make(ENV, junk).cardsVerify('t', '1')).rejects.toBeInstanceOf(BadGatewayException);
  });
});
