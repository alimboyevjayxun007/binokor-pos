import {
  Body, Controller, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Patch, Post, Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { OrdersService } from './orders.service.js';
import {
  AddPaymentDto, CreateOrderDto, OrderQueryDto, UpdateOrderStatusDto,
} from './dto/order.dto.js';
import { CurrentUser, Roles, type AuthUser } from '../../common/index.js';
import { UserRole } from '../../database/entities/enums.js';

@ApiTags('Sotuvlar')
@ApiBearerAuth()
@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  @ApiOperation({ summary: "Sotuvlar ro'yxati" })
  findAll(@Query() query: OrderQueryDto) {
    return this.orders.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: "Sotuv tafsiloti (items va payments bilan)" })
  @ApiResponse({ status: 404, description: 'Sotuv topilmadi' })
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.orders.findOne(id);
  }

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
}
