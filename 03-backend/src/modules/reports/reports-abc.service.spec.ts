/** ADR-17 — `ReportsService.abc` guards that reject before any query (no database). */
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { ReportsService } from './reports.service.js';

const service = new ReportsService(null as never, null as never, null as never, null as never, null as never);
const base = { dimension: 'product', metric: 'revenue', from: '2026-01-01', to: '2026-01-31' } as const;

describe('ReportsService.abc guards', () => {
  it('profit without reports.stock -> 403', async () => {
    await expect(service.abc({ ...base, metric: 'profit' } as never, 1, ['reports.abc'])).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('customer dimension without customers.read -> 403', async () => {
    await expect(service.abc({ ...base, dimension: 'customer' } as never, 1, ['reports.abc'])).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('bad thresholds -> 400', async () => {
    await expect(service.abc({ ...base, aShare: 95, bShare: 80 }, 1, [])).rejects.toBeInstanceOf(BadRequestException);
  });
  it('from after to -> 400', async () => {
    await expect(service.abc({ ...base, from: '2026-02-01' }, 1, [])).rejects.toBeInstanceOf(BadRequestException);
  });
});
