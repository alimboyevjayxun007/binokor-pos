import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean, IsEmail, IsEnum, IsNotEmpty, IsOptional, IsString, Matches, MaxLength, MinLength,
  ValidateIf,
} from 'class-validator';
import { CustomerType } from '../../../database/entities/enums.js';
import { PaginationDto } from '../../../common/index.js';

/** Brief 4.9 — mijoz yaratish shartlari */
export class CreateCustomerDto {
  @ApiProperty({ example: 'Alimboyev Jayxun' })
  @IsString()
  @MinLength(2, { message: "F.I.Sh./nomi kamida 2 belgidan iborat bo'lishi kerak" })
  @MaxLength(150, { message: "F.I.Sh./nomi 150 belgidan oshmasligi kerak" })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  full_name: string;

  @ApiPropertyOptional({ enum: CustomerType, default: CustomerType.JISMONIY })
  @IsOptional()
  @IsEnum(CustomerType, { message: 'Bunday mijoz turi mavjud emas' })
  type?: CustomerType;

  @ApiPropertyOptional({ example: '+998901234567' })
  @IsOptional()
  @Matches(/^\+998\d{9}$/, { message: "Telefon raqami +998XXXXXXXXX ko'rinishida bo'lishi kerak" })
  phone?: string;

  @ApiPropertyOptional({ example: 'mijoz@example.com' })
  @IsOptional()
  @IsEmail({}, { message: "Email formati noto'g'ri" })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  email?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  address?: string;

  /**
   * YURIDIK mijozlar uchun INN majburiy (9 raqam) — brief talabi.
   * JISMONIY mijozlar uchun bu maydon umuman tekshirilmaydi.
   */
  @ApiPropertyOptional({ example: '123456789', description: 'Yuridik shaxs uchun majburiy, 9 raqam' })
  @ValidateIf((dto: CreateCustomerDto) => dto.type === CustomerType.YURIDIK)
  @IsNotEmpty({ message: 'Yuridik shaxs uchun INN majburiy' })
  @Matches(/^\d{9}$/, { message: 'Yuridik shaxs uchun INN majburiy' })
  inn?: string;
}

export class UpdateCustomerDto extends PartialType(CreateCustomerDto) {}

/** `GET /customers` so'rov parametrlari (brief talabi) */
export class CustomerQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: CustomerType })
  @IsOptional()
  @IsEnum(CustomerType, { message: 'Bunday mijoz turi mavjud emas' })
  type?: CustomerType;

  @ApiPropertyOptional({ description: "Faqat qarzdor mijozlar", default: false })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  onlyDebtors?: boolean;
}
