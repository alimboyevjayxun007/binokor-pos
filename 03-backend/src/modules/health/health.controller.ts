import { Controller, Get, NotFoundException } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { Public } from '../../common/index.js';

/**
 * `GET /health/database` — name of the database this server is connected to.
 *
 * `04-database/testlar/integratsiya-test.py` calls it before its first write and
 * stops when the name differs from its own `PG_DB`. Everything else on this API
 * needs a token, and logging in writes to `audit_logs`, so without a public
 * read-only route the script could not check the target before changing data.
 *
 * Public on purpose, and hidden (404) in production: the database name is not
 * worth exposing there, and the check is only needed for development and test.
 * The name comes from the live connection (`current_database()`), not from the
 * configuration, so it also proves the connection works.
 */
@ApiTags('Salomatlik')
@Controller('health')
export class HealthController {
  constructor(
    private readonly config: ConfigService,
    private readonly dataSource: DataSource,
  ) {}

  @Public()
  @Get('database')
  @ApiOperation({ summary: "Server ulangan baza nomi (production da yo'q)" })
  @ApiResponse({ status: 200, description: '{ database } — joriy ulanishdagi baza nomi' })
  @ApiResponse({ status: 404, description: 'NODE_ENV=production' })
  async database(): Promise<{ database: string }> {
    if (this.config.get<string>('nodeEnv') === 'production') {
      throw new NotFoundException();
    }
    const rows: Array<{ database: string }> = await this.dataSource.query(
      'SELECT current_database() AS database',
    );
    return { database: rows[0].database };
  }
}
