import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { UsersService } from './users.service.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { QueryUserDto } from './dto/query-user.dto.js';
import { CurrentUser, RequirePermission, type AuthUser } from '../../common/index.js';

/**
 * Brief section 6 — `users.manage` belongs to ADMIN by default. A non-ADMIN who is
 * granted it can create and manage warehouse and sales accounts only
 * (`UsersService`).
 */
@ApiTags('Foydalanuvchilar')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @RequirePermission('users.manage')
  @ApiOperation({ summary: "Foydalanuvchilar ro'yxati" })
  findAll(@Query() dto: QueryUserDto, @CurrentUser() user: AuthUser) {
    return this.users.findAll(dto, user);
  }

  @Get(':id')
  @RequirePermission('users.manage')
  @ApiOperation({ summary: 'Bitta foydalanuvchi' })
  @ApiResponse({ status: 404, description: 'Foydalanuvchi topilmadi' })
  findOne(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.users.findOne(id, user);
  }

  @Post()
  @RequirePermission('users.manage')
  @ApiOperation({ summary: 'Yangi foydalanuvchi yaratish' })
  @ApiResponse({ status: 409, description: 'Email allaqachon band' })
  create(@Body() dto: CreateUserDto, @CurrentUser() user: AuthUser) {
    return this.users.create(dto, user);
  }

  @Patch(':id')
  @RequirePermission('users.manage')
  @ApiOperation({ summary: 'Foydalanuvchini tahrirlash' })
  @ApiResponse({ status: 404, description: 'Foydalanuvchi topilmadi' })
  @ApiResponse({ status: 409, description: 'Email allaqachon band' })
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateUserDto, @CurrentUser() user: AuthUser) {
    return this.users.update(id, dto, user);
  }

  @Delete(':id')
  @RequirePermission('users.manage')
  @ApiOperation({ summary: "Foydalanuvchini o'chirish" })
  @ApiResponse({ status: 400, description: "O'z hisobini o'chirishga urinish" })
  @ApiResponse({ status: 409, description: 'Foydalanuvchining sotuvlari bor' })
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.users.remove(id, user);
  }
}
