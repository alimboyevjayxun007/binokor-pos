import {
  Body, Controller, Headers, HttpCode, HttpException, HttpStatus, Logger, Post, Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { AllowWhenRestricted, Public, RawResponse, WindowLimiter } from '../../common/index.js';
import { PAYME_ERROR } from './payme.errors.js';
import { PaymeService } from './payme.service.js';

/**
 * ADR-16 — Payme Merchant API: ONE JSON-RPC 2.0 endpoint, called by Payme servers.
 *
 * - `@Public()`: authenticated by `Authorization: Basic base64(login:key)` inside
 *   `PaymeService` (wrong credentials: JSON-RPC error -32504), not by a user token.
 * - `@RawResponse()`: a bare JSON-RPC body, no `{ data }` envelope.
 * - HTTP status is always 200; errors are in the body. The generic audit interceptor
 *   skips this route (the service writes `PAYME_*` audit rows itself).
 * - `@SkipThrottle()`: Payme retries aggressively; the Basic auth is the protection.
 * - The body is read as `unknown` on purpose: no DTO validation (a 400 would break the protocol).
 */
@ApiTags('Payme (Merchant API)')
@Public()
@AllowWhenRestricted()
@SkipThrottle()
@RawResponse()
@Controller('payme')
export class PaymeController {
  private readonly logger = new Logger(PaymeController.name);
  /** M4 — failed authentications per IP: after 10 in a minute that IP gets HTTP 429 until the window ends. */
  private readonly failedAuth = new WindowLimiter(10, 60_000);

  constructor(private readonly payme: PaymeService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Payme Merchant API (JSON-RPC 2.0) — faqat Payme serverlari chaqiradi' })
  async handle(
    @Body() body: unknown,
    @Headers('authorization') authorization: string | undefined,
    @Req() req: Request,
  ) {
    const ip = req.ip ?? 'unknown';
    // A blocked IP is refused BEFORE the key is compared; valid requests from other IPs are never throttled.
    if (this.failedAuth.isBlocked(ip)) {
      // The exception filter answers a /payme 429 with the JSON-RPC -32504 body.
      throw new HttpException('Too Many Requests', HttpStatus.TOO_MANY_REQUESTS);
    }
    const response = await this.payme.handle(body, authorization);
    if ('error' in response && response.error.code === PAYME_ERROR.AUTH) {
      const count = this.failedAuth.record(ip);
      // Counts only: never the Authorization header, the body or any key material.
      this.logger.warn(`Payme autentifikatsiyasi muvaffaqiyatsiz: IP ${ip}, oxirgi daqiqada ${count}-urinish`);
    }
    return response;
  }
}
