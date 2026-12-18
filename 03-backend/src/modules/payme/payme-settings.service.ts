import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { paymeConfigFromEnv, type PaymeConfig } from '../../config/configuration.js';

/** Typed access to the `payme.*` configuration (ADR-16). Values are never logged. */
@Injectable()
export class PaymeSettingsService {
  constructor(private readonly config: ConfigService) {}

  get cfg(): PaymeConfig {
    return this.config.get<PaymeConfig>('payme') ?? paymeConfigFromEnv({});
  }

  /** The Merchant API key of the active mode (`PAYME_KEY` in prod, `PAYME_TEST_KEY` in test). */
  get merchantKey(): string {
    return this.cfg.mode === 'prod' ? this.cfg.key : this.cfg.testKey;
  }

  /** The Merchant API can authenticate requests only when a key is set. */
  get merchantApiConfigured(): boolean {
    return this.merchantKey !== '';
  }

  /** How long after the paid block started a refund is still allowed (ms). */
  get refundGraceMs(): number {
    return this.cfg.refundGraceHours * 3_600_000;
  }

  /** The hosted checkout link can be built only with a merchant id. */
  get checkoutConfigured(): boolean {
    return this.cfg.merchantId !== '';
  }

  get subscribeConfigured(): boolean {
    return this.cfg.subscribeId !== '' && this.cfg.subscribeKey !== '';
  }
}
