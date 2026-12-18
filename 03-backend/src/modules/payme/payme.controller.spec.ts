/** M4 — failed Payme authentications are throttled per IP; valid requests are never counted. */
import { HttpException, Logger } from '@nestjs/common';
import type { Request } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { PaymeController } from './payme.controller.js';
import type { PaymeService } from './payme.service.js';

const req = (ip: string) => ({ ip }) as unknown as Request;
const AUTH_ERROR = { jsonrpc: '2.0', id: 1, error: { code: -32504, message: { uz: 'x' } } };
const OK = { jsonrpc: '2.0', id: 1, result: { allow: true } };

function build(responder: (auth?: string) => unknown) {
  const service = { handle: vi.fn(async (_body: unknown, auth?: string) => responder(auth)) } as unknown as PaymeService;
  return { controller: new PaymeController(service), service };
}

describe('PaymeController failed-auth throttle', () => {
  it('blocks an IP after 10 failed authentications with 429, without leaking the header into logs', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { controller, service } = build((auth) => (auth === 'good' ? OK : AUTH_ERROR));
    for (let i = 0; i < 10; i += 1) {
      expect(await controller.handle({ id: 1 }, 'Basic SECRET-HEADER-VALUE', req('10.0.0.1'))).toEqual(AUTH_ERROR);
    }
    await expect(controller.handle({ id: 1 }, 'good', req('10.0.0.1'))).rejects.toBeInstanceOf(HttpException);
    // the blocked request is refused before the service (and the key comparison) runs
    expect((service.handle as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(10);
    expect(warn).toHaveBeenCalled();
    expect(warn.mock.calls.map((c) => String(c[0])).join('\n')).not.toContain('SECRET-HEADER-VALUE');
    warn.mockRestore();
  });

  it('other IPs and valid requests are never throttled', async () => {
    const { controller } = build((auth) => (auth === 'good' ? OK : AUTH_ERROR));
    for (let i = 0; i < 50; i += 1) expect(await controller.handle({ id: 1 }, 'good', req('10.0.0.2'))).toEqual(OK);
    for (let i = 0; i < 10; i += 1) await controller.handle({ id: 1 }, 'bad', req('10.0.0.3'));
    expect(await controller.handle({ id: 1 }, 'good', req('10.0.0.4'))).toEqual(OK);
  });
});
