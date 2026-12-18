/** ADR-16 — pure Payme helpers: Basic auth, error bodies, filter mapping, checkout URL, amounts. */
import { BadRequestException, HttpException, NotFoundException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { checkPaymeBasicAuth } from './payme-auth.util.js';
import { buildCheckoutUrl, toTiyin } from './payme-checkout.util.js';
import { isPaymeRequest, paymeFilterBody } from './payme-filter.util.js';
import { PAYME_ERROR, PaymeError, paymeErrorBody } from './payme.errors.js';
import { paymeConfigFromEnv, paymeConfigWarnings } from '../../config/configuration.js';

const basic = (login: string, key: string) => `Basic ${Buffer.from(`${login}:${key}`).toString('base64')}`;

describe('checkPaymeBasicAuth', () => {
  it('accepts the right login:key', () => {
    expect(checkPaymeBasicAuth(basic('Paycom', 's3cret'), 'Paycom', 's3cret')).toBe(true);
  });
  it('keys may contain a colon', () => {
    expect(checkPaymeBasicAuth(basic('Paycom', 'a:b'), 'Paycom', 'a:b')).toBe(true);
  });
  it.each([
    ['missing header', undefined],
    ['wrong scheme', 'Bearer abc'],
    ['no colon', `Basic ${Buffer.from('nocolon').toString('base64')}`],
    ['wrong key', basic('Paycom', 'nope')],
    ['wrong login', basic('Other', 's3cret')],
  ])('rejects %s', (_name, header) => {
    expect(checkPaymeBasicAuth(header, 'Paycom', 's3cret')).toBe(false);
  });
  it('rejects everything when no key is configured', () => {
    expect(checkPaymeBasicAuth(basic('Paycom', ''), 'Paycom', '')).toBe(false);
  });
});

describe('error bodies', () => {
  it('carries code, localized message and data; id defaults to null', () => {
    const body = paymeErrorBody(undefined, new PaymeError(PAYME_ERROR.INVOICE_NOT_FOUND, 'invoice_id'));
    expect(body.jsonrpc).toBe('2.0');
    expect(body.id).toBeNull();
    expect(body.error.code).toBe(-31050);
    expect(body.error.data).toBe('invoice_id');
    expect(Object.keys(body.error.message).sort()).toEqual(['en', 'ru', 'uz']);
  });
  it('has every documented code', () => {
    const byValue = (a: number, b: number) => a - b;
    expect(Object.values(PAYME_ERROR).sort(byValue)).toEqual(
      [-32700, -32600, -32601, -32504, -32400, -32300, -31050, -31008, -31007, -31003, -31001].sort(byValue),
    );
  });
});

describe('filter mapping (HTTP 200 JSON-RPC errors)', () => {
  it('recognises the payme path with and without the prefix and query', () => {
    expect(isPaymeRequest({ originalUrl: '/api/v1/payme' })).toBe(true);
    expect(isPaymeRequest({ originalUrl: '/payme/?x=1' })).toBe(true);
    expect(isPaymeRequest({ originalUrl: '/api/v1/payments' })).toBe(false);
  });
  it('maps body-parser failures to -32700', () => {
    expect(paymeFilterBody({ type: 'entity.parse.failed' }).error.code).toBe(-32700);
  });
  it('maps the body-parser BadRequestException (invalid JSON) to -32700', () => {
    expect(paymeFilterBody(new BadRequestException('Unexpected end of JSON input')).error.code).toBe(-32700);
  });
  it('maps a wrong HTTP method (404) to -32300', () => {
    expect(paymeFilterBody(new NotFoundException()).error.code).toBe(-32300);
  });
  it('maps anything else to -32400', () => {
    expect(paymeFilterBody(new Error('boom')).error.code).toBe(-32400);
    expect(paymeFilterBody(new HttpException('x', 500)).error.code).toBe(-32400);
  });
});

describe('checkout url and amounts', () => {
  const cfg = paymeConfigFromEnv({ PAYME_MERCHANT_ID: 'MID1', PAYME_RETURN_URL: 'https://app.test/subscription' });

  it('base64 encodes m, ac.invoice_id, a, l and c', () => {
    const url = buildCheckoutUrl(cfg, 42, 29900000);
    expect(url.startsWith('https://test.paycom.uz/')).toBe(true);
    const decoded = Buffer.from(url.split('/').pop()!, 'base64').toString('utf8');
    expect(decoded).toBe('m=MID1;ac.invoice_id=42;a=29900000;l=uz;c=https://app.test/subscription');
  });
  it('omits c when no return url, uses the prod host in prod mode', () => {
    const prod = paymeConfigFromEnv({ PAYME_MODE: 'prod', PAYME_MERCHANT_ID: 'M' });
    const url = buildCheckoutUrl(prod, 1, 100);
    expect(url.startsWith('https://checkout.paycom.uz/')).toBe(true);
    expect(Buffer.from(url.split('/').pop()!, 'base64').toString('utf8')).toBe('m=M;ac.invoice_id=1;a=100;l=uz');
  });
  it('an explicit PAYME_CHECKOUT_URL wins', () => {
    const custom = paymeConfigFromEnv({ PAYME_CHECKOUT_URL: 'https://x.test/' });
    expect(buildCheckoutUrl(custom, 1, 1).startsWith('https://x.test/')).toBe(true);
  });
  it('toTiyin rounds price*100', () => {
    expect(toTiyin(299000)).toBe(29900000);
    expect(toTiyin(10.005)).toBe(1001);
    expect(toTiyin(0.1 + 0.2)).toBe(30);
  });
});

describe('config', () => {
  it('defaults: test mode, login Paycom, test hosts', () => {
    const cfg = paymeConfigFromEnv({});
    expect(cfg).toMatchObject({ mode: 'test', login: 'Paycom', vatPercent: 0, key: '', testKey: '' });
    expect(cfg.subscribeApiUrl).toBe('https://checkout.test.paycom.uz/api');
  });
  it('warns when production still runs in test mode with a key set (never prints the key)', () => {
    const warnings = paymeConfigWarnings({ NODE_ENV: 'production', PAYME_MODE: 'test', PAYME_TEST_KEY: 'k-123' });
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).not.toContain('k-123');
    expect(paymeConfigWarnings({ NODE_ENV: 'production', PAYME_MODE: 'prod', PAYME_KEY: 'k' })).toEqual([]);
    expect(paymeConfigWarnings({ NODE_ENV: 'production', PAYME_MODE: 'test' })).toEqual([]);
  });
});
