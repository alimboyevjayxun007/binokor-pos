import { Body, Controller, Get, HttpCode, HttpStatus, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuthService } from './auth.service.js';
import {
  ChangePasswordDto, LoginDto, RefreshDto, RegisterDto, UpdateProfileDto,
} from './dto/auth.dto.js';
import { CurrentUser, Public, type AuthUser } from '../../common/index.js';

@ApiTags('Autentifikatsiya')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('register')
  @ApiOperation({ summary: "Ro'yxatdan o'tish" })
  @ApiResponse({ status: 201, description: 'Hisob yaratildi, tokenlar qaytarildi' })
  @ApiResponse({ status: 409, description: 'Email allaqachon band' })
  register(@Body() dto: RegisterDto) {
    return this.auth.register(dto);
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Tizimga kirish' })
  @ApiResponse({ status: 200, description: 'Tokenlar va foydalanuvchi ma\'lumoti' })
  @ApiResponse({ status: 401, description: "Email yoki parol noto'g'ri" })
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto);
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Tokenni yangilash' })
  refresh(@Body() dto: RefreshDto) {
    return this.auth.refresh(dto.refresh_token);
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Tizimdan chiqish' })
  logout() {
    // Tokenlar stateless — server tomonda saqlanmaydi, shuning uchun chiqish
    // mijoz tomonda tokenni o'chirish bilan amalga oshadi. Endpoint mijoz
    // kodining bir xil qolishi uchun saqlanadi.
    return { success: true };
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Joriy foydalanuvchi' })
  me(@CurrentUser() user: AuthUser) {
    return this.auth.findById(user.id);
  }

  @Patch('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: "Profil ma'lumotlarini tahrirlash" })
  updateProfile(@CurrentUser() user: AuthUser, @Body() dto: UpdateProfileDto) {
    return this.auth.updateProfile(user.id, dto);
  }

  @Patch('change-password')
  @ApiBearerAuth()
  @ApiOperation({ summary: "Parolni o'zgartirish" })
  @ApiResponse({ status: 400, description: "Joriy parol noto'g'ri" })
  async changePassword(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto) {
    await this.auth.changePassword(user.id, dto);
    return { success: true, message: 'Parol yangilandi' };
  }
}
