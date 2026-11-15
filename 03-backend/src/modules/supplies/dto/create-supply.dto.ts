import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize, IsArray, IsInt, IsNumber, IsOptional, IsPositive, IsString, Min, MinLength, ValidateNested,
} from 'class-validator';

/** `POST /supplies` faktura qatori — brief: RET-05. */
export class CreateSupplyItemDto {
  @ApiProperty({ example: 1 })
  @IsInt({ message: "Mahsulot ID butun son bo'lishi kerak" })
  product_id: number;

  @ApiProperty({ example: 100 })
  @IsNumber({}, { message: "Miqdor son bo'lishi kerak" })
  @IsPositive({ message: "Miqdor noldan katta bo'lishi kerak" })
  quantity: number;

  @ApiProperty({ example: 45000 })
  @IsNumber({}, { message: "Kelish narxi son bo'lishi kerak" })
  @Min(0, { message: "Kelish narxi manfiy bo'lishi mumkin emas" })
  purchase_price: number;
}

/**
 * `POST /supplies` tanasi — RET-05: ta'minotchidan kelgan faktura.
 *
 * Yaratilgan zahoti har bir qator uchun `stock_movements`ga `KIRIM`
 * yoziladi (alohida "tasdiqlash" bosqichi yo'q — faktura kiritilishining
 * o'zi qabul qilinganini bildiradi).
 */
export class CreateSupplyDto {
  @ApiProperty({ example: 1 })
  @IsInt({ message: "Ta'minotchi ID butun son bo'lishi kerak" })
  supplier_id: number;

  @ApiProperty({ example: 1 })
  @IsInt({ message: "Ombor ID butun son bo'lishi kerak" })
  warehouse_id: number;

  @ApiProperty({ example: 'NAK-2026-00123' })
  @IsString()
  @MinLength(1, { message: "Faktura raqami bo'sh bo'lishi mumkin emas" })
  invoice_number: string;

  @ApiProperty({ type: [CreateSupplyItemDto] })
  @IsArray()
  @ArrayMinSize(1, { message: "Kamida bitta mahsulot qatori bo'lishi kerak" })
  @ValidateNested({ each: true })
  @Type(() => CreateSupplyItemDto)
  items: CreateSupplyItemDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  note?: string;
}
