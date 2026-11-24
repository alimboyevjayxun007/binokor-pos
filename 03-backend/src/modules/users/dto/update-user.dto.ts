import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean, IsEmail, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength,
} from 'class-validator';
import { UserRole } from '../../../database/entities/enums.js';
import { ASSIGNABLE_USER_ROLES } from './assignable-roles.js';

/**
 * Foydalanuvchini tahrirlash — barcha maydonlar ixtiyoriy.
 * Parol berilsa qayta hashlanadi (`UsersService.update`).
 */
export class UpdateUserDto {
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

  @ApiPropertyOptional({ enum: ASSIGNABLE_USER_ROLES })
  @IsOptional()
  @IsIn(ASSIGNABLE_USER_ROLES, { message: 'Bunday rol mavjud emas' })
  role?: UserRole;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean({ message: "is_active true yoki false bo'lishi kerak" })
  is_active?: boolean;
}
