import {
  Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Patch, Post, Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CustomersService } from './customers.service.js';
import { CreateCustomerDto, CustomerQueryDto, UpdateCustomerDto } from './dto/customer.dto.js';
import { Roles } from '../../common/index.js';
import { UserRole } from '../../database/entities/enums.js';

@ApiTags('Mijozlar')
@ApiBearerAuth()
@Controller('customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  @ApiOperation({ summary: "Mijozlar ro'yxati" })
  findAll(@Query() query: CustomerQueryDto) {
    return this.customers.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Mijoz tafsiloti' })
  @ApiResponse({ status: 404, description: 'Mijoz topilmadi' })
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.customers.findOne(id);
  }

  @Post()
  @ApiOperation({ summary: 'Yangi mijoz yaratish' })
  create(@Body() dto: CreateCustomerDto) {
    return this.customers.create(dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: "Mijoz ma'lumotlarini tahrirlash" })
  @ApiResponse({ status: 404, description: 'Mijoz topilmadi' })
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateCustomerDto) {
    return this.customers.update(id, dto);
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN, UserRole.MENEJER)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Mijozni o'chirish" })
  @ApiResponse({ status: 404, description: 'Mijoz topilmadi' })
  @ApiResponse({ status: 409, description: "Bu mijozning sotuvlari bor — o'chirib bo'lmaydi" })
  async remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    await this.customers.remove(id);
  }
}
