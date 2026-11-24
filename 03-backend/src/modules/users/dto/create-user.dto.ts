import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean, IsEmail, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength,
} from 'class-validator';
import { UserRole } from '../../../database/entities/enums.js';
import { ASSIGNABLE_USER_ROLES } from './assignable-roles.js';

/** Brief 4.1 + 6-bo'lim — yangi foydalanuvchi yaratish (faqat ADMIN). */
export class CreateUserDto {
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

  @ApiProperty({ enum: ASSIGNABLE_USER_ROLES, example: UserRole.SOTUVCHI })
  @IsIn(ASSIGNABLE_USER_ROLES, { message: 'Bunday rol mavjud emas' })
  role: UserRole;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean({ message: "is_active true yoki false bo'lishi kerak" })
  is_active?: boolean;
}
