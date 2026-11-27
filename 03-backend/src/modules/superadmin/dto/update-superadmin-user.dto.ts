import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean, IsEmail, IsEnum, IsOptional, IsString, Matches, MaxLength, MinLength,
} from 'class-validator';
import { UserRole } from '../../../database/entities/enums.js';

/**
 * SA-backend ishchi agentining bo'shlig'i — `PATCH /superadmin/users/:id`:
 * `SuperadminUsersPage.tsx`dagi "Tahrirlash"/"Faollashtirish" tugmalari
 * (`superadmin.api.ts:132-137`) `Partial<CreatePlatformUserPayload>`
 * yuboradi — ba'zan TO'LIQ forma (`full_name`/`email`/`phone`/`role`/
 * `is_active`/`password`), ba'zan FAQAT `{ is_active: true }` (tezkor
 * "Faollashtirish" amali). Shuning uchun BARCHA maydon IXTIYORIY.
 *
 * `create-superadmin-user.dto.ts` BILAN BIR XIL sabab bilan `role` — TO'LIQ
 * `UserRole` enum (`ASSIGNABLE_USER_ROLES` EMAS, `users/dto/update-user.
 * dto.ts`dagidan FARQLI): bu platforma darajasi, SA-07 — SUPERADMIN rolini
 * FAQAT shu, SUPERADMIN-only endpoint orqali berish/olish mumkin
 * (`@Roles(UserRole.SUPERADMIN)` controller darajasida buni ta'minlaydi).
 */
export class UpdateSuperadminUserDto {
  @ApiPropertyOptional({ example: 'Karimova Nilufar' })
  @IsOptional()
  @IsString()
  @MinLength(2, { message: "F.I.Sh. kamida 2 belgidan iborat bo'lishi kerak" })
  @MaxLength(120, { message: "F.I.Sh. 120 belgidan oshmasligi kerak" })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  full_name?: string;

  @ApiPropertyOptional({ example: 'yangi.xodim@binokor.uz' })
  @IsOptional()
  @IsEmail({}, { message: "Email formati noto'g'ri" })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  email?: string;

  @ApiPropertyOptional({ example: 'YangiParol123!', description: "Berilsa qayta hashlanadi" })
  @IsOptional()
  @IsString()
  @MinLength(8, { message: "Parol kamida 8 belgidan iborat bo'lishi kerak" })
  @Matches(/(?=.*[A-Za-z])(?=.*\d)/, { message: "Parolda kamida bitta harf va bitta raqam bo'lishi kerak" })
  password?: string;

  @ApiPropertyOptional({ example: '+998901234567' })
  @IsOptional()
  @Matches(/^\+998\d{9}$/, { message: "Telefon raqami +998XXXXXXXXX ko'rinishida bo'lishi kerak" })
  phone?: string;

  @ApiPropertyOptional({ enum: UserRole, description: 'SUPERADMIN HAM mumkin (SA-07 — faqat shu endpoint orqali)' })
  @IsOptional()
  @IsEnum(UserRole, { message: 'Bunday rol mavjud emas' })
  role?: UserRole;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean({ message: "is_active true yoki false bo'lishi kerak" })
  is_active?: boolean;
}
