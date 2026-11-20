import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, Roles, type AuthUser } from '../../common/index.js';
import { UserRole } from '../../database/entities/index.js';
import { StockMovementsService } from './stock-movements.service.js';
import { CreateStockMovementDto } from './dto/create-stock-movement.dto.js';
import { StockMovementQueryDto } from './dto/stock-movement-query.dto.js';

@ApiTags('Ombor harakatlari')
@ApiBearerAuth()
@Controller('stock-movements')
export class StockMovementsController {
  constructor(private readonly movements: StockMovementsService) {}

  @Get()
  @ApiOperation({ summary: 'Kirim/chiqim/korreksiya jurnali' })
  findAll(@Query() query: StockMovementQueryDto, @CurrentUser() user: AuthUser) {
    return this.movements.findAll(query, user);
  }

  // SYS-01 (ACCEPTANCE.md): haqiqiy ombor sur'atini to'xtatmaydigan yumshoq limit.
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Roles(UserRole.ADMIN, UserRole.MENEJER, UserRole.OMBORCHI)
  @Post()
  @ApiOperation({ summary: 'Yangi kirim/chiqim/korreksiya yaratish' })
  @ApiResponse({ status: 404, description: 'Mahsulot yoki ombor topilmadi' })
  @ApiResponse({ status: 409, description: "Omborda yetarli qoldiq yo'q" })
  create(@Body() dto: CreateStockMovementDto, @CurrentUser() user: AuthUser) {
    return this.movements.create(dto, user);
  }
}
