import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean, IsInt, IsNumber, IsOptional, IsString, Matches, MaxLength, Min, MinLength,
} from 'class-validator';

export class CreateProductDto {
  @ApiProperty({ example: 'SEM-M400-50', minLength: 2, maxLength: 40 })
  @IsString({ message: "SKU matn bo'lishi kerak" })
  @MinLength(2, { message: "SKU kamida 2 belgidan iborat bo'lishi kerak" })
  @MaxLength(40, { message: "SKU 40 belgidan oshmasligi kerak" })
  @Matches(/^[A-Z0-9-]+$/i, { message: "SKU faqat lotin harf, raqam va chiziqchadan iborat bo'lishi kerak" })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  sku: string;

  @ApiProperty({ example: 'Sement M400 50kg qop', minLength: 2, maxLength: 180 })
  @IsString({ message: "Nomi matn bo'lishi kerak" })
  @MinLength(2, { message: "Nomi kamida 2 belgidan iborat bo'lishi kerak" })
  @MaxLength(180, { message: "Nomi 180 belgidan oshmasligi kerak" })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  name: string;

  @ApiProperty({ example: 1 })
  @IsInt({ message: "Kategoriya ID si butun son bo'lishi kerak" })
  category_id: number;

  @ApiProperty({ example: 1 })
  @IsInt({ message: "O'lchov birligi ID si butun son bo'lishi kerak" })
  unit_id: number;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @IsInt({ message: "Yetkazib beruvchi ID si butun son bo'lishi kerak" })
  supplier_id?: number;

  @ApiProperty({ example: 48000, description: "Tannarx (so'm)" })
  @IsNumber({}, { message: "Tannarx son bo'lishi kerak" })
  @Min(0, { message: "Tannarx 0 dan kichik bo'lishi mumkin emas" })
  purchase_price: number;

  @ApiProperty({ example: 52000, description: "Sotuv narxi (so'm)" })
  @IsNumber({}, { message: "Sotuv narxi son bo'lishi kerak" })
  @Min(0, { message: "Sotuv narxi 0 dan kichik bo'lishi mumkin emas" })
  sale_price: number;

  @ApiProperty({ example: 50, description: 'Kritik qoldiq chegarasi (bitta ombor uchun)' })
  @IsNumber({}, { message: "Kritik qoldiq son bo'lishi kerak" })
  @Min(0, { message: "Kritik qoldiq 0 dan kichik bo'lishi mumkin emas" })
  min_stock: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString({ message: "Izoh matn bo'lishi kerak" })
  description?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean({ message: "is_active true/false bo'lishi kerak" })
  is_active?: boolean;
}
