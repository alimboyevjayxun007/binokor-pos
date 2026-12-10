import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthUser } from '../../common/index.js';
import { ShopConfigService } from './shop-config.service.js';
import { ReceiptConfigQueryDto } from './dto/store-requisites.dto.js';

export type { ReceiptConfigResponse } from './shop-config.service.js';

/**
 * `GET /config/receipt` — `ReceiptPrint.tsx` (POS-02) chaqiradigan yengil
 * konfiguratsiya endpointi. Chekda qonun talab qiladigan do'kon rekvizitlari
 * (STIR/INN, rasmiy nomi, manzil, telefon, kassa/fiskal modul raqami),
 * `docs/tahlil/03-QONUNCHILIK-VA-INTEGRATSIYALAR.md` (48-53 qatorlar).
 *
 * No `@Roles` and no `@RequirePermission` on purpose: authentication is enough
 * (global `JwtAuthGuard`). Every role prints receipts, SUPERADMIN may read it
 * too, and the shop details are not secret. `shop_config.read` therefore cannot
 * be overridden per user on this route.
 *
 * ADR-13 — values come from the current store row (`stores`) with a per-field
 * `.env` fallback (`config/configuration.ts` -> `shop.*`); `?cashRegisterId=`
 * adds that register's details. Empty values are `null` — the frontend shows
 * "sozlanmagan"/"—", a fake value is never printed (BRIEF.md 6-qoida).
 */
@ApiTags('Konfiguratsiya')
@ApiBearerAuth()
@Controller('config')
export class ShopConfigController {
  constructor(private readonly shopConfig: ShopConfigService) {}

  @Get('receipt')
  @ApiOperation({ summary: "Chek rekvizitlari (do'kon STIR/INN, manzil, telefon, fiskal modul raqami, kassa)" })
  @ApiResponse({ status: 404, description: 'Kassa topilmadi' })
  getReceiptConfig(@Query() query: ReceiptConfigQueryDto, @CurrentUser() user: AuthUser) {
    return this.shopConfig.receipt(user, query.cashRegisterId);
  }
}
