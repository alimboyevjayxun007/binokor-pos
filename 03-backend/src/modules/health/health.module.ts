import { Module } from '@nestjs/common';
import { HealthController } from './health.controller.js';

/** `GET /health/database` — see `HealthController`. */
@Module({
  controllers: [HealthController],
})
export class HealthModule {}
