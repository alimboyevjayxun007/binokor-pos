import {
  Body, Controller, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Patch, Post, Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { OrdersService } from './orders.service.js';
import {
  AddPaymentDto, AssignDeliveryDto, CreateOrderDto, OrderQueryDto, UpdateOrderStatusDto,
} from './dto/order.dto.js';
import { CurrentUser, RequirePermission, type AuthUser } from '../../common/index.js';

@ApiTags('Sotuvlar')
@ApiBearerAuth()
@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  // D3 — STATIK yo'l (`/orders/delivery-candidates`) `@Get(':id')`dan
  // OLDIN e'lon qilinishi SHART: aks holda `delivery-candidates` satri
  // `:id` parametriga tushib, `ParseIntPipe` uni 400 bilan rad etardi
  // (Nest/Express yo'llarni e'lon qilingan tartibda sinaydi).
  @Get('delivery-candidates')
  @RequirePermission('orders.delivery_candidates.read')
  @ApiOperation({ summary: "Yetkazishga tayinlash uchun xodimlar ro'yxati (OMBORCHI/ADMIN/MENEJER)" })
  deliveryCandidates(@CurrentUser() user: AuthUser) {
    return this.orders.deliveryCandidates(user);
  }

  @Get()
  @RequirePermission('orders.read')
  @ApiOperation({ summary: "Sotuvlar ro'yxati" })
  findAll(@Query() query: OrderQueryDto, @CurrentUser() user: AuthUser) {
    return this.orders.findAll(query, user);
  }

  @Get(':id')
  @RequirePermission('orders.read')
  @ApiOperation({ summary: "Sotuv tafsiloti (items va payments bilan)" })
  @ApiResponse({ status: 404, description: 'Sotuv topilmadi' })
  findOne(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.orders.findOne(id, user);
  }

  // SYS-01 (ACCEPTANCE.md): kassa tezligini to'xtatmaydigan, lekin cheksiz
  // skript bilan sotuv "to'ldirishning" oldini oluvchi yumshoq limit.
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  // SEC-04 (ACCEPTANCE.md): by default OMBORCHI cannot sell — the role only
  // works with stock movements (`/stock-movements`).
  @Post()
  @RequirePermission('orders.create')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Yangi sotuv yaratish' })
  @ApiResponse({ status: 400, description: "Savat bo'sh yoki mijoz/ombor tanlanmagan" })
  @ApiResponse({ status: 409, description: "Omborda yetarli qoldiq yo'q" })
  create(@Body() dto: CreateOrderDto, @CurrentUser() user: AuthUser) {
    return this.orders.create(dto, user);
  }

  @Patch(':id/status')
  @RequirePermission('orders.update_status')
  @ApiOperation({ summary: "Sotuv holatini o'zgartirish" })
  @ApiResponse({ status: 404, description: 'Sotuv topilmadi' })
  @ApiResponse({ status: 409, description: "Bekor qilingan sotuvning holatini o'zgartirib bo'lmaydi" })
  updateStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateOrderStatusDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.orders.updateStatus(id, dto, user);
  }

  // SEC-04 (ACCEPTANCE.md): taking a payment is a cash desk action too — not
  // granted to OMBORCHI by default.
  @Post(':id/payments')
  @RequirePermission('orders.payments.create')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "Sotuvga to'lov qo'shish" })
  @ApiResponse({ status: 404, description: 'Sotuv topilmadi' })
  @ApiResponse({ status: 409, description: "To'lov qoldiqdan ko'p yoki sotuv bekor qilingan" })
  addPayment(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AddPaymentDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.orders.addPayment(id, dto, user);
  }

  // D3 — ACCEPTANCE.md (D): assigning a delivery belongs to ADMIN/MENEJER by
  // default.
  @Patch(':id/delivery')
  @RequirePermission('orders.delivery.assign')
  @ApiOperation({ summary: 'Buyurtmani yetkazishga tayinlash' })
  @ApiResponse({ status: 404, description: "Sotuv yoki yetkazuvchi topilmadi" })
  @ApiResponse({ status: 400, description: "Yetkazuvchi roli mos emas" })
  @ApiResponse({ status: 409, description: "Bekor qilingan sotuvga tayinlab bo'lmaydi" })
  assignDelivery(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AssignDeliveryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.orders.assignDelivery(id, dto, user);
  }

  // D3 — the assignee completes their own delivery; only ADMIN/MENEJER may
  // complete somebody else's (enforced in the service).
  @Patch(':id/delivery/complete')
  @RequirePermission('orders.delivery.complete')
  @ApiOperation({ summary: "Yetkazishni yakunlash (\"Yetkazildi\")" })
  @ApiResponse({ status: 403, description: "Bu sotuv sizga tayinlanmagan" })
  @ApiResponse({ status: 409, description: "Hali tayinlanmagan yoki allaqachon yetkazilgan" })
  completeDelivery(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.orders.completeDelivery(id, user);
  }
}
