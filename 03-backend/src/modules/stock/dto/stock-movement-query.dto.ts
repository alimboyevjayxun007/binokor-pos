import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsDateString, IsEnum, IsInt, IsOptional } from 'class-validator';
import { PaginationDto } from '../../../common/index.js';
import { MovementType } from '../../../database/entities/index.js';

/** `GET /stock-movements` so'rov parametrlari (brief 6-bo'lim + harakat filtrlari). */
export class StockMovementQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: MovementType })
  @IsOptional()
  @IsEnum(MovementType, { message: "Harakat turi KIRIM, CHIQIM yoki KORREKSIYA bo'lishi kerak" })
  type?: MovementType;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => (value === undefined || value === '' ? undefined : Number(value)))
  @IsInt({ message: "Ombor ID butun son bo'lishi kerak" })
  warehouseId?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => (value === undefined || value === '' ? undefined : Number(value)))
  @IsInt({ message: "Mahsulot ID butun son bo'lishi kerak" })
  productId?: number;

  @ApiPropertyOptional({ example: '2026-01-01', description: "Sana oralig'i boshi (YYYY-MM-DD)" })
  @IsOptional()
  @IsDateString({ strict: true }, { message: "Sana YYYY-MM-DD ko'rinishida bo'lishi kerak" })
  from?: string;

  @ApiPropertyOptional({ example: '2026-12-31', description: "Sana oralig'i oxiri (YYYY-MM-DD)" })
  @IsOptional()
  @IsDateString({ strict: true }, { message: "Sana YYYY-MM-DD ko'rinishida bo'lishi kerak" })
  to?: string;
}
