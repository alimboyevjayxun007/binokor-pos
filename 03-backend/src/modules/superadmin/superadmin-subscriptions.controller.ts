import {
  Body, Controller, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Patch, Post, Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission, Roles } from '../../common/index.js';
import { UserRole } from '../../database/entities/enums.js';
import { SuperadminSubscriptionsService } from './superadmin-subscriptions.service.js';
import {
  AssignSubscriptionDto, QueryPaymentDto, QuerySubscriptionDto,
} from './dto/subscription-admin.dto.js';

/**
 * ADR-15/16 — store subscriptions, manual restriction and the Payme payment list,
 * SUPERADMIN only (`@Roles` + `platform.subscriptions.manage`).
 */
@ApiTags('Superadmin — obunalar')
@ApiBearerAuth()
@Roles(UserRole.SUPERADMIN)
@RequirePermission('platform.subscriptions.manage')
@Controller('superadmin')
export class SuperadminSubscriptionsController {
  constructor(private readonly service: SuperadminSubscriptionsService) {}

  @Get('subscriptions')
  @ApiOperation({ summary: "Barcha do'kon obunalari (status filtri, qolgan kun)" })
  findAll(@Query() dto: QuerySubscriptionDto) {
    return this.service.findAll(dto);
  }

  @Get('payments')
  @ApiOperation({ summary: "Payme tranzaksiyalari ro'yxati" })
  findPayments(@Query() dto: QueryPaymentDto) {
    return this.service.findPayments(dto);
  }

  @Get('stores/:id/subscription')
  @ApiOperation({ summary: "Do'kon obunasi: tarif, muddat, cheklov, limitlar, foydalanish" })
  getForStore(@Param('id', ParseIntPipe) id: number) {
    return this.service.getForStore(id);
  }

  @Patch('stores/:id/subscription')
  @ApiOperation({ summary: "Do'konga tarif/muddat/status tayinlash" })
  assign(@Param('id', ParseIntPipe) id: number, @Body() dto: AssignSubscriptionDto) {
    return this.service.assign(id, dto);
  }

  @Post('stores/:id/restrict')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Do'kon kirishini qo'lda cheklash (reason MANUAL)" })
  restrict(@Param('id', ParseIntPipe) id: number) {
    return this.service.restrict(id);
  }

  @Post('stores/:id/unrestrict')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Do'kon cheklovini qo'lda ochish" })
  unrestrict(@Param('id', ParseIntPipe) id: number) {
    return this.service.unrestrict(id);
  }
}
