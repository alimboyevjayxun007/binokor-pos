import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean, IsEmail, IsEnum, IsInt, IsOptional, IsString, Matches, MaxLength, MinLength,
} from 'class-validator';
import { UserRole } from '../../../database/entities/enums.js';

/**
 * SA-03 (ACCEPTANCE-2.md) — `POST /superadmin/users`: platforma darajasida
 * xodim yaratish. `users/dto/create-user.dto.ts`dan ATAYLAB ALOHIDA
 * (bu yerda emas, `ASSIGNABLE_USER_ROLES` qo'llanmaydi) — SA-07/A.4:
 * FAQAT shu, SUPERADMIN-only endpoint orqali `role: SUPERADMIN` qiymatini
 * berish mumkin (`@Roles(UserRole.SUPERADMIN)` controller darajasida buni
 * qattiq cheklaydi — do'kon ADMINi bu endpointga UMUMAN yetib bormaydi).
 *
 * `store_id` IXTIYORIY — SUPERADMIN foydalanuvchini DO'KONSIZ ham
 * yaratishi mumkin (keyin SA-04 orqali biriktiradi).
 */
export class CreateSuperadminUserDto {
  @ApiProperty({ example: 'Karimova Nilufar' })
  @IsString()
  @MinLength(2, { message: "F.I.Sh. kamida 2 belgidan iborat bo'lishi kerak" })
  @MaxLength(120, { message: "F.I.Sh. 120 belgidan oshmasligi kerak" })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  full_name: string;

  @ApiProperty({ example: 'yangi.xodim@binokor.uz' })
  @IsEmail({}, { message: "Email formati noto'g'ri" })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  email: string;

  @ApiProperty({ example: 'Parol123!', description: "Kamida 8 belgi, harf va raqam bo'lishi shart" })
  @IsString()
  @MinLength(8, { message: "Parol kamida 8 belgidan iborat bo'lishi kerak" })
  @Matches(/(?=.*[A-Za-z])(?=.*\d)/, { message: "Parolda kamida bitta harf va bitta raqam bo'lishi kerak" })
  password: string;

  @ApiPropertyOptional({ example: '+998901234567' })
  @IsOptional()
  @Matches(/^\+998\d{9}$/, { message: "Telefon raqami +998XXXXXXXXX ko'rinishida bo'lishi kerak" })
  phone?: string;

  @ApiProperty({ enum: UserRole, example: UserRole.ADMIN, description: 'SUPERADMIN HAM mumkin (SA-07 — faqat shu endpoint orqali)' })
  @IsEnum(UserRole, { message: 'Bunday rol mavjud emas' })
  role: UserRole;

  @ApiPropertyOptional({ example: 1, description: "Ixtiyoriy — darhol biriktirish uchun (MAJBURIY emas)" })
  @IsOptional()
  @IsInt({ message: "Do'kon ID si butun son bo'lishi kerak" })
  store_id?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean({ message: "is_active true/false bo'lishi kerak" })
  is_active?: boolean;
}
