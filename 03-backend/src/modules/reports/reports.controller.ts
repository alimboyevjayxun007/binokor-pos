import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ReportsService } from './reports.service.js';
import { SalesQueryDto } from './dto/sales-query.dto.js';
import { Roles } from '../../common/index.js';
import { UserRole } from '../../database/entities/enums.js';

@ApiTags('Hisobotlar')
@ApiBearerAuth()
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  /**
   * Boshqaruv paneli (dashboard) statistikasi — tizimga kirgan barcha rollar
   * (ADMIN, MENEJER, SOTUVCHI, OMBORCHI) uchun ochiq, chunki har bir xodim
   * bosh sahifada umumiy ko'rsatkichlarni ko'rishi lozim.
   */
  @Get('dashboard')
  @ApiOperation({ summary: 'Boshqaruv paneli statistikasi' })
  dashboard() {
    return this.reports.dashboard();
  }

  /**
   * Sotuv hisoboti — umumiy moliyaviy aylanma va tushumlar maxfiy
   * bo'lganligi sababli faqat ADMIN va MENEJER uchun ruxsat berilgan.
   */
  @Get('sales')
  @Roles(UserRole.ADMIN, UserRole.MENEJER)
  @ApiOperation({ summary: "Sotuv hisoboti (sana oralig'i)" })
  sales(@Query() dto: SalesQueryDto) {
    return this.reports.sales(dto);
  }

  /**
   * Ombor hisoboti — mahsulot qoldiqlari va ularning tannarxi tahlili
   * faqat boshqaruv darajasidagi ADMIN va MENEJER uchun ruxsat etilgan.
   */
  @Get('stock')
  @Roles(UserRole.ADMIN, UserRole.MENEJER)
  @ApiOperation({ summary: 'Ombor hisoboti' })
  stock() {
    return this.reports.stock();
  }
}
