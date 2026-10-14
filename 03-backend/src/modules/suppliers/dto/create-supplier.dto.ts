import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEmail, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class CreateSupplierDto {
  @ApiProperty({ example: 'Qizilqum Sement AJ', minLength: 2, maxLength: 150 })
  @IsString({ message: "Nomi matn bo'lishi kerak" })
  @MinLength(2, { message: "Nomi kamida 2 belgidan iborat bo'lishi kerak" })
  @MaxLength(150, { message: "Nomi 150 belgidan oshmasligi kerak" })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  name: string;

  @ApiPropertyOptional({ example: 'Aliyev Vali' })
  @IsOptional()
  @IsString({ message: "Kontakt shaxs matn bo'lishi kerak" })
  contact_person?: string;

  @ApiPropertyOptional({ example: '+998901234567' })
  @IsOptional()
  @Matches(/^\+998\d{9}$/, { message: "Telefon raqami +998XXXXXXXXX ko'rinishida bo'lishi kerak" })
  phone?: string;

  @ApiPropertyOptional({ example: 'info@qizilqum-sement.uz' })
  @IsOptional()
  @IsEmail({}, { message: "Email formati noto'g'ri" })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  email?: string;

  @ApiPropertyOptional({ example: 'Navoiy viloyati, Qiziltepa tumani' })
  @IsOptional()
  @IsString({ message: "Manzil matn bo'lishi kerak" })
  address?: string;

  @ApiPropertyOptional({ example: '123456789', description: '9 xonali STIR' })
  @IsOptional()
  @Matches(/^\d{9}$/, { message: "INN 9 xonali raqamdan iborat bo'lishi kerak" })
  inn?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean({ message: "is_active true/false bo'lishi kerak" })
  is_active?: boolean;
}
