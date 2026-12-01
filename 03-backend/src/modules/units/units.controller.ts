import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UnitsService } from './units.service.js';
import { PaginationDto } from '../../common/index.js';

// Undecorated on purpose: open to every role including SUPERADMIN, so
// `units.read` cannot be overridden per user.
@ApiTags("O'lchov birliklari")
@ApiBearerAuth()
@Controller('units')
export class UnitsController {
  constructor(private readonly units: UnitsService) {}

  @Get()
  @ApiOperation({ summary: "Barcha o'lchov birliklari ro'yxati" })
  findAll(@Query() dto: PaginationDto) {
    return this.units.findAll(dto);
  }
}
