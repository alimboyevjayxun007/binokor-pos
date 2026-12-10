import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermission, type AuthUser } from '../../common/index.js';
import { ShopConfigService } from './shop-config.service.js';
import { UpdateStoreRequisitesDto } from './dto/store-requisites.dto.js';

/**
 * ADR-13 — requisites of the current store printed on receipts. Reading uses
 * `shop_config.read` (every store role; SUPERADMIN has no store), editing
 * `stores.requisites.manage` (ADMIN).
 */
@ApiTags('Konfiguratsiya')
@ApiBearerAuth()
@Controller('store')
export class StoreRequisitesController {
  constructor(private readonly shopConfig: ShopConfigService) {}

  @Get('requisites')
  @RequirePermission('shop_config.read')
  @ApiOperation({ summary: "Joriy do'kon rekvizitlari (rasmiy nomi, STIR/JSHSHIR, manzil, telefon)" })
  getRequisites(@CurrentUser() user: AuthUser) {
    return this.shopConfig.getRequisites(user);
  }

  @Patch('requisites')
  @RequirePermission('stores.requisites.manage')
  @ApiOperation({ summary: "Joriy do'kon rekvizitlarini tahrirlash (ADMIN)" })
  @ApiResponse({ status: 400, description: "STIR 9 raqamdan yoki JSHSHIR 14 raqamdan iborat bo'lishi kerak" })
  updateRequisites(@Body() dto: UpdateStoreRequisitesDto, @CurrentUser() user: AuthUser) {
    return this.shopConfig.updateRequisites(dto, user);
  }
}
