import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

/**
 * SA-01 (ACCEPTANCE-2.md) — `POST /superadmin/stores`. `name` UNIQUE EMAS
 * (MT-01 chekka holati — ikki mustaqil do'kon tasodifan bir xil nom
 * tanlashi mumkin, biznes cheklovi yo'q), shuning uchun bu yerda
 * uniqueness tekshiruvi YO'Q — faqat bo'sh bo'lmasligi talab qilinadi.
 */
export class CreateStoreDto {
  @ApiProperty({ example: "Qurilish Mollari Olami MChJ", minLength: 2, maxLength: 150 })
  @IsString({ message: "Nomi matn bo'lishi kerak" })
  @MinLength(2, { message: "Nomi kamida 2 belgidan iborat bo'lishi kerak" })
  @MaxLength(150, { message: "Nomi 150 belgidan oshmasligi kerak" })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  name: string;

  @ApiPropertyOptional({ example: "Qurilish Mollari Olami MChJ" })
  @IsOptional()
  @IsString({ message: "Yuridik nomi matn bo'lishi kerak" })
  @MaxLength(200)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  legal_name?: string;

  @ApiPropertyOptional({ example: '123456789' })
  @IsOptional()
  @IsString({ message: "STIR matn bo'lishi kerak" })
  @MaxLength(20)
  inn?: string;

  @ApiPropertyOptional({ example: "Toshkent, Chilonzor tumani" })
  @IsOptional()
  @IsString({ message: "Manzil matn bo'lishi kerak" })
  address?: string;

  @ApiPropertyOptional({ example: '+998712001455' })
  @IsOptional()
  @IsString({ message: "Telefon matn bo'lishi kerak" })
  @MaxLength(20)
  phone?: string;
}
