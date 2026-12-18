import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ReportsService } from './reports.service.js';
import { SalesQueryDto } from './dto/sales-query.dto.js';
import { TopProductsQueryDto } from './dto/top-products-query.dto.js';
import { AbcQueryDto } from './dto/abc-query.dto.js';
import { SalesChartQueryDto } from './dto/sales-chart-query.dto.js';
import { CurrentUser, RequirePermission, type AuthUser } from '../../common/index.js';

@ApiTags('Hisobotlar')
@ApiBearerAuth()
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  /**
   * Dashboard statistics — every store role holds `reports.dashboard` by default,
   * because each employee should see the summary on the home page.
   */
  @Get('dashboard')
  @RequirePermission('reports.dashboard')
  @ApiOperation({ summary: 'Boshqaruv paneli statistikasi' })
  dashboard(@CurrentUser() user: AuthUser) {
    return this.reports.dashboard(user.role, user.id, user.storeId, user.permissions ?? []);
  }

  /**
   * ADR-14 — dashboard turnover chart by range (month / quarter / year), under
   * the dashboard permission and the dashboard's role rules (OMBORCHI 403,
   * SOTUVCHI own sales only).
   */
  @Get('sales-chart')
  @RequirePermission('reports.dashboard')
  @ApiOperation({ summary: "Bosh sahifa sotuv grafigi (oy / chorak / yil)" })
  salesChart(@Query() dto: SalesChartQueryDto, @CurrentUser() user: AuthUser) {
    return this.reports.salesChart(dto.range, user.role, user.id, user.storeId);
  }

  /**
   * Sales report — turnover and revenue are confidential, so by default only
   * ADMIN and MENEJER hold the permission.
   */
  @Get('sales')
  @RequirePermission('reports.sales')
  @ApiOperation({ summary: "Sotuv hisoboti (sana oralig'i)" })
  sales(@Query() dto: SalesQueryDto, @CurrentUser() user: AuthUser) {
    return this.reports.sales(dto, user.storeId, user.permissions ?? []);
  }

  /**
   * Stock report — balances and their cost analysis; by default only the
   * managing roles ADMIN and MENEJER hold the permission.
   */
  @Get('stock')
  @RequirePermission('reports.stock')
  @ApiOperation({ summary: 'Ombor hisoboti' })
  stock(@CurrentUser() user: AuthUser) {
    return this.reports.stock(user.storeId);
  }

  /**
   * Top products — marked in ACCEPTANCE.md section B as "required by the brief,
   * missing in code". It exposes revenue, so by default ADMIN/MENEJER only.
   */
  @Get('top-products')
  @RequirePermission('reports.top_products')
  @ApiOperation({ summary: "Eng ko'p sotilgan mahsulotlar (davr bo'yicha)" })
  topProducts(@Query() dto: TopProductsQueryDto, @CurrentUser() user: AuthUser) {
    return this.reports.topProducts(dto, user.storeId);
  }

  /**
   * ADR-17 — ABC analysis. `reports.abc` (ADMIN, MENEJER); profit additionally
   * needs `reports.stock`, the customer dimension `customers.read`.
   */
  @Get('abc')
  @RequirePermission('reports.abc')
  @ApiOperation({ summary: 'ABC tahlil (mahsulot / kategoriya / mijoz)' })
  abc(@Query() dto: AbcQueryDto, @CurrentUser() user: AuthUser) {
    return this.reports.abc(dto, user.storeId, user.permissions ?? []);
  }
}
