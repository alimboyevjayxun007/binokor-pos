import { Body, Controller, Get, HttpCode, HttpStatus, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service.js';
import {
  ChangePasswordDto, LoginDto, RefreshDto, RegisterDto, SelectStoreDto, UpdateProfileDto,
} from './dto/auth.dto.js';
import { AllowWhenRestricted, CurrentUser, Public, type AuthUser } from '../../common/index.js';

/**
 * SYS-01 — `/auth/register`, `/auth/login`, `/auth/refresh` ochiq (public)
 * endpointlar bo'lgani uchun global cheklovdan QATTIQROQ limit kerak
 * (brute-force / ro'yxatdan o'tish spami himoyasi).
 *
 * `limit`/`ttl` FUNKSIYA sifatida berilgan — shu bilan qiymat har bir
 * so'rovda `process.env` dan o'qiladi (dekorator esa modul YUKLANISH
 * vaqtida bir marta baholanadi, bu paytda `.env` hali o'qilmagan bo'ladi).
 * Shu tufayli test muhitida `AUTH_THROTTLE_LIMIT`/`AUTH_THROTTLE_TTL`
 * orqali qiymatni o'zgartirish mumkin — serverni qayta ishga tushirmasdan.
 *
 * Standart limit `30` (soha mutaxassisi auditi, A++ 3-band) — bu IP
 * bo'yicha hisoblanadi, shuning uchun qasddan bo'shroq: bitta Wi-Fi ortida
 * bir necha kassir bir vaqtda kirishi 429ga olib kelmasligi kerak. Haqiqiy
 * brute-force himoyasi `LoginAttemptsService` (email bo'yicha, 5 xato → 15
 * daqiqa blok) orqali, IP'dan mustaqil ravishda ta'minlanadi.
 */
const AUTH_THROTTLE = {
  default: {
    limit: () => Number(process.env.AUTH_THROTTLE_LIMIT ?? 30),
    ttl: () => Number(process.env.AUTH_THROTTLE_TTL ?? 60) * 1000,
  },
};

@ApiTags('Autentifikatsiya')
// ADR-16 — login/profile stay reachable while the store is restricted (the ADMIN must be able to pay).
@AllowWhenRestricted()
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Throttle(AUTH_THROTTLE)
  @Post('register')
  @ApiOperation({ summary: "Ro'yxatdan o'tish" })
  @ApiResponse({
    status: 201,
    description:
      "development/test: hisob yaratildi, tokenlar qaytarildi. production: hisob " +
      "is_active=false bilan yaratiladi, token QAYTARILMAYDI — faqat ADMIN tasdiqlashini " +
      'kutish xabari (SEC-01).',
  })
  @ApiResponse({ status: 409, description: 'Email allaqachon band' })
  register(@Body() dto: RegisterDto) {
    return this.auth.register(dto);
  }

  @Public()
  @Throttle(AUTH_THROTTLE)
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Tizimga kirish' })
  @ApiResponse({ status: 200, description: 'Tokenlar va foydalanuvchi ma\'lumoti' })
  @ApiResponse({ status: 401, description: "Email yoki parol noto'g'ri" })
  @ApiResponse({ status: 429, description: "Juda ko'p urinish — vaqtincha bloklandi" })
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto);
  }

  @Public()
  @Throttle(AUTH_THROTTLE)
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Tokenni yangilash' })
  refresh(@Body() dto: RefreshDto) {
    return this.auth.refresh(dto.refresh_token);
  }

  @Public()
  @Throttle(AUTH_THROTTLE)
  @Post('select-store')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "SA-06: 2+ do'konli foydalanuvchi — tanlangan do'kon uchun yakuniy token" })
  @ApiResponse({ status: 200, description: 'Tokenlar va foydalanuvchi ma\'lumoti' })
  @ApiResponse({ status: 401, description: 'Tanlov tokeni yaroqsiz yoki muddati tugagan' })
  @ApiResponse({ status: 403, description: "Bu do'konga kirish huquqi yo'q" })
  selectStore(@Body() dto: SelectStoreDto) {
    return this.auth.selectStore(dto);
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
  async me(@CurrentUser() user: AuthUser) {
    // PRM-02/05 (ACCEPTANCE-2.md, A.5) — `permissions` `JwtStrategy.
    // validate()` da HAR so'rovda (keshlanmagan) qayta hisoblangan
    // effektiv ruxsat kodlari — frontend D.1/D.3 (`can(user, code)`)
    // shundan foydalanadi. `User` entity'siga ustun QO'SHILMAYDI (DB
    // ustuni emas, faqat shu javobga QO'SHIB qo'yiladi).
    const dbUser = await this.auth.findById(user.id);
    // ADR-16 — `store_restricted` lets the frontend redirect to /subscription.
    return Object.assign(dbUser, { permissions: user.permissions, store_restricted: user.storeRestricted === true });
  }

  @Get('me/export')
  @ApiBearerAuth()
  @ApiOperation({ summary: "O'RQ-547: xodim o'z shaxsiy ma'lumotlarini eksport qiladi" })
  @ApiResponse({ status: 200, description: "full_name, email, phone, role, created_at — password_hash hech qachon" })
  exportMyData(@CurrentUser() user: AuthUser) {
    return this.auth.exportMyData(user.id);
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
