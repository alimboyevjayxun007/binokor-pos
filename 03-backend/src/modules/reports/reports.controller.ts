import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ReportsService } from './reports.service.js';
import { SalesQueryDto } from './dto/sales-query.dto.js';
import { Roles } from '../../common/index.js';
import { UserRole } from '../../database/entities/enums.js';

/** Brief 6-bo'lim — `/reports/*` faqat ADMIN va MENEJER uchun. */
@ApiTags('Hisobotlar')
@ApiBearerAuth()
@Roles(UserRole.ADMIN, UserRole.MENEJER)
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('dashboard')
  @ApiOperation({ summary: 'Boshqaruv paneli statistikasi' })
  dashboard() {
    return this.reports.dashboard();
  }

  @Get('sales')
  @ApiOperation({ summary: "Sotuv hisoboti (sana oralig'i)" })
  sales(@Query() dto: SalesQueryDto) {
    return this.reports.sales(dto);
  }

  @Get('stock')
  @ApiOperation({ summary: 'Ombor hisoboti' })
  stock() {
    return this.reports.stock();
  }
}
