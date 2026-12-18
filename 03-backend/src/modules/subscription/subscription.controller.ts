import {
  Body, Controller, Get, HttpCode, HttpException, HttpStatus, Param, ParseIntPipe, Post, Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  AllowWhenRestricted, CurrentUser, PaginationDto, RequirePermission, WindowLimiter, type AuthUser,
} from '../../common/index.js';
import { SubscriptionService } from './subscription.service.js';
import { CreateInvoiceDto } from './dto/create-invoice.dto.js';
import { CardTokenDto, CreateCardDto, VerifyCardDto } from './dto/card.dto.js';

/**
 * ADR-16 — the store's own subscription. `@AllowWhenRestricted()` keeps the whole controller
 * reachable while the store is restricted: that is exactly where the ADMIN pays to unlock it.
 * `subscription.read` (ADMIN, MENEJER), `subscription.pay` (ADMIN).
 */
@ApiTags('Obuna (do\'kon)')
@ApiBearerAuth()
@AllowWhenRestricted()
@Controller('subscription')
export class SubscriptionController {
  /**
   * L1 — card endpoints are brute-force targets (SMS codes, card tokens): at most 5 calls per
   * minute per user and endpoint. Keyed by user id (the global throttler runs before the JWT guard
   * and only knows the IP).
   */
  private readonly cardLimiter = new WindowLimiter(5, 60_000);

  constructor(private readonly service: SubscriptionService) {}

  private cardThrottle(endpoint: string, user: AuthUser): void {
    const key = `${endpoint}:${user.id}`;
    if (this.cardLimiter.isBlocked(key)) {
      throw new HttpException(
        "Juda ko'p urinish. Bir daqiqadan keyin qaytadan urinib ko'ring.",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    this.cardLimiter.record(key);
  }

  @Get()
  @RequirePermission('subscription.read')
  @ApiOperation({ summary: "Joriy obuna: tarif, holat, qolgan kun, cheklov, limitlar va foydalanish" })
  current(@CurrentUser() user: AuthUser) {
    return this.service.getCurrent(user);
  }

  @Get('tariffs')
  @RequirePermission('subscription.read')
  @ApiOperation({ summary: 'Faol tariflar' })
  tariffs() {
    return this.service.listTariffs();
  }

  @Post('invoices')
  @RequirePermission('subscription.pay')
  @ApiOperation({ summary: "Hisob-faktura yaratish (PENDING) + Payme checkout_url" })
  @ApiResponse({ status: 503, description: 'Payme sozlanmagan' })
  createInvoice(@CurrentUser() user: AuthUser, @Body() dto: CreateInvoiceDto) {
    return this.service.createInvoice(user, dto.tariff_id);
  }

  @Get('invoices')
  @RequirePermission('subscription.read')
  @ApiOperation({ summary: "Hisob-fakturalar ro'yxati (sahifalangan)" })
  invoices(@CurrentUser() user: AuthUser, @Query() dto: PaginationDto) {
    return this.service.listInvoices(user, dto);
  }

  @Post('cards')
  @RequirePermission('subscription.pay')
  @ApiOperation({ summary: "Karta qo'shish (Payme cards.create) — karta ma'lumoti saqlanmaydi" })
  createCard(@CurrentUser() user: AuthUser, @Body() dto: CreateCardDto) {
    this.cardThrottle('cards', user);
    return this.service.createCard(dto);
  }

  @Post('cards/verify-code')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('subscription.pay')
  @ApiOperation({ summary: 'SMS tasdiq kodini yuborish (cards.get_verify_code)' })
  cardVerifyCode(@CurrentUser() user: AuthUser, @Body() dto: CardTokenDto) {
    this.cardThrottle('cards/verify-code', user);
    return this.service.cardVerifyCode(dto.token);
  }

  @Post('cards/verify')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('subscription.pay')
  @ApiOperation({ summary: 'SMS kodni tasdiqlash (cards.verify)' })
  cardVerify(@CurrentUser() user: AuthUser, @Body() dto: VerifyCardDto) {
    this.cardThrottle('cards/verify', user);
    return this.service.cardVerify(dto.token, dto.code);
  }

  @Post('invoices/:id/pay-by-card')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('subscription.pay')
  @ApiOperation({ summary: "Hisob-fakturani karta tokeni bilan to'lash (receipts.create + receipts.pay)" })
  payByCard(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CardTokenDto,
  ) {
    this.cardThrottle('pay-by-card', user);
    return this.service.payByCard(user, id, dto.token);
  }
}
