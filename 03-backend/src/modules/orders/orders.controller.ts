import {
  Body, Controller, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Patch, Post, Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { OrdersService } from './orders.service.js';
import {
  AddPaymentDto, AssignDeliveryDto, CreateOrderDto, OrderQueryDto, UpdateOrderStatusDto,
} from './dto/order.dto.js';
import { CurrentUser, Roles, type AuthUser } from '../../common/index.js';
import { UserRole } from '../../database/entities/enums.js';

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
  @Roles(UserRole.ADMIN, UserRole.MENEJER)
  @ApiOperation({ summary: "Yetkazishga tayinlash uchun xodimlar ro'yxati (OMBORCHI/ADMIN/MENEJER)" })
  deliveryCandidates(@CurrentUser() user: AuthUser) {
    return this.orders.deliveryCandidates(user);
  }

  @Get()
  @ApiOperation({ summary: "Sotuvlar ro'yxati" })
  findAll(@Query() query: OrderQueryDto, @CurrentUser() user: AuthUser) {
    return this.orders.findAll(query, user);
  }

  @Get(':id')
  @ApiOperation({ summary: "Sotuv tafsiloti (items va payments bilan)" })
  @ApiResponse({ status: 404, description: 'Sotuv topilmadi' })
  findOne(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.orders.findOne(id, user);
  }

  // SYS-01 (ACCEPTANCE.md): kassa tezligini to'xtatmaydigan, lekin cheksiz
  // skript bilan sotuv "to'ldirishning" oldini oluvchi yumshoq limit.
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  // SEC-04 (ACCEPTANCE.md): OMBORCHI kassa/sotuv qila olmasligi kerak —
  // u faqat ombor harakatlari (`/stock-movements`) bilan shug'ullanadi.
  @Roles(UserRole.ADMIN, UserRole.MENEJER, UserRole.SOTUVCHI)
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Yangi sotuv yaratish' })
  @ApiResponse({ status: 400, description: "Savat bo'sh yoki mijoz/ombor tanlanmagan" })
  @ApiResponse({ status: 409, description: "Omborda yetarli qoldiq yo'q" })
  create(@Body() dto: CreateOrderDto, @CurrentUser() user: AuthUser) {
    return this.orders.create(dto, user);
  }

  @Patch(':id/status')
  @Roles(UserRole.ADMIN, UserRole.MENEJER)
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

  // SEC-04 (ACCEPTANCE.md): to'lov qabul qilish ham kassa amali — OMBORCHI
  // kiritmaydi.
  @Roles(UserRole.ADMIN, UserRole.MENEJER, UserRole.SOTUVCHI)
  @Post(':id/payments')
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

  // D3 — ACCEPTANCE.md (D-bo'lim izohi): yetkazishga tayinlash faqat
  // ADMIN/MENEJER qo'lida.
  @Patch(':id/delivery')
  @Roles(UserRole.ADMIN, UserRole.MENEJER)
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

  // D3 — tayinlangan OMBORCHI o'zi yakunlaydi; ADMIN/MENEJER istisno
  // sifatida boshqa yetkazuvchi nomidan ham yakunlashi mumkin.
  @Patch(':id/delivery/complete')
  @Roles(UserRole.ADMIN, UserRole.MENEJER, UserRole.OMBORCHI)
  @ApiOperation({ summary: "Yetkazishni yakunlash (\"Yetkazildi\")" })
  @ApiResponse({ status: 403, description: "Bu sotuv sizga tayinlanmagan" })
  @ApiResponse({ status: 409, description: "Hali tayinlanmagan yoki allaqachon yetkazilgan" })
  completeDelivery(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.orders.completeDelivery(id, user);
  }
}
