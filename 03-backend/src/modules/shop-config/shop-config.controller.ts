import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../../config/configuration.js';

/**
 * DE-FIX band 1 (D/E-bo'lim soha mutaxassisi qabul auditi, POS-02) — chekda
 * qonun talab qiladigan do'kon rekvizitlari (STIR/INN, rasmiy nomi, manzil,
 * telefon, kassa/fiskal modul raqami). `docs/tahlil/03-QONUNCHILIK-VA-
 * INTEGRATSIYALAR.md` (48-53 qatorlar).
 */
export interface ReceiptConfigResponse {
  legal_name: string;
  inn: string | null;
  address: string | null;
  phone: string | null;
  /** 943-son Qaror rekviziti. `null` — hali sozlanmagan (soxta raqam chiqarilmaydi). */
  fiscal_module_number: string | null;
}

/**
 * `GET /config/receipt` — `ReceiptPrint.tsx` (POS-02) chaqiradigan yengil
 * konfiguratsiya endpointi.
 *
 * No `@Roles` and no `@RequirePermission` on purpose: authentication is enough
 * (global `JwtAuthGuard`). Every role prints receipts, SUPERADMIN may read it
 * too, and the shop details are not secret. `shop_config.read` therefore cannot
 * be overridden per user.
 *
 * Qiymatlar `.env` dan keladi (`config/configuration.ts` -> `shop.*`),
 * qattiq kodlanmagan. Bo'sh bo'lsa `null` qaytariladi — frontend
 * "sozlanmagan"/"—" ko'rsatadi, SOXTA qiymat hech qachon chiqmaydi
 * (BRIEF.md 6-qoida, `NullFiscalAdapter` bilan bir xil falsafa).
 */
@ApiTags('Konfiguratsiya')
@ApiBearerAuth()
@Controller('config')
export class ShopConfigController {
  constructor(private readonly config: ConfigService<AppConfig, true>) {}

  @Get('receipt')
  @ApiOperation({ summary: "Chek rekvizitlari (do'kon STIR/INN, manzil, telefon, fiskal modul raqami)" })
  getReceiptConfig(): ReceiptConfigResponse {
    const shop = this.config.get('shop', { infer: true });
    return {
      legal_name: shop.legalName || 'BINOKOR',
      inn: shop.inn || null,
      address: shop.address || null,
      phone: shop.phone || null,
      fiscal_module_number: shop.fiscalModuleNumber || null,
    };
  }
}
