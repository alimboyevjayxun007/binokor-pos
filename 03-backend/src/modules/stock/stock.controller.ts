import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { StockService } from './stock.service.js';
import { StockQueryDto, StockSummaryQueryDto } from './dto/stock-query.dto.js';

@ApiTags('Ombor qoldiqlari')
@ApiBearerAuth()
@Controller('stock')
export class StockController {
  constructor(private readonly stock: StockService) {}

  @Get('summary')
  @ApiOperation({ summary: 'Qoldiqlar xulosasi (omborlar, umumiy qiymat, darajalar)' })
  summary(@Query() query: StockSummaryQueryDto) {
    return this.stock.summary(query);
  }

  @Get()
  @ApiOperation({ summary: "Qoldiqlar ro'yxati, mahsulot kesimida" })
  findAll(@Query() query: StockQueryDto) {
    return this.stock.findAll(query);
  }
}
