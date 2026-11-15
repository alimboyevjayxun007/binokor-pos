import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean, IsEnum, IsInt, IsNumber, IsOptional, IsPositive, IsString, Min,
} from 'class-validator';
import { MovementReference, MovementType } from '../../../database/entities/index.js';

/** `POST /stock-movements` tanasi — kirim/chiqim/korreksiya yaratish (brief 5.1-5.3). */
export class CreateStockMovementDto {
  @ApiProperty({ example: 1 })
  @IsInt({ message: "Mahsulot ID butun son bo'lishi kerak" })
  product_id: number;

  @ApiProperty({ example: 1 })
  @IsInt({ message: "Ombor ID butun son bo'lishi kerak" })
  warehouse_id: number;

  @ApiProperty({ enum: MovementType })
  @IsEnum(MovementType, { message: "Harakat turi KIRIM, CHIQIM yoki KORREKSIYA bo'lishi kerak" })
  type: MovementType;

  @ApiProperty({ example: 10 })
  @IsNumber({}, { message: "Miqdor son bo'lishi kerak" })
  @IsPositive({ message: "Miqdor noldan katta bo'lishi kerak" })
  quantity: number;

  @ApiPropertyOptional({ example: 48000, default: 0 })
  @IsOptional()
  @IsNumber({}, { message: "Narx son bo'lishi kerak" })
  @Min(0, { message: "Narx manfiy bo'lishi mumkin emas" })
  unit_price?: number;

  @ApiPropertyOptional({ enum: MovementReference })
  @IsOptional()
  @IsEnum(MovementReference, { message: "Manba turi ORDER, SUPPLY yoki MANUAL bo'lishi kerak" })
  reference_type?: MovementReference;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  note?: string;

  /**
   * RET-07 — faqat `type=KORREKSIYA` uchun ma'noga ega: `true` bo'lsa
   * inventarizatsiyada chiqqan ortiqcha tovar qoldiqqa QO'SHILADI. Berilmasa
   * (yoki `false`) — hozirgidek AYIRILADI (orqaga moslik). `KIRIM`/`CHIQIM`
   * uchun bu maydon e'tiborga olinmaydi.
   */
  @ApiPropertyOptional({ default: false, description: "Faqat KORREKSIYA: true=qoldiqqa qo'shish, false=ayirish" })
  @IsOptional()
  @IsBoolean({ message: "is_increase mantiqiy (true/false) qiymat bo'lishi kerak" })
  is_increase?: boolean;
}
