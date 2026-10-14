import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional } from 'class-validator';
import { PaginationDto } from '../../../common/index.js';
import type { StockLevel } from '../../../common/index.js';

const STOCK_LEVELS: StockLevel[] = ['KRITIK', 'KAM', 'YETARLI'];

/** `GET /stock` so'rov parametrlari. */
export class StockQueryDto extends PaginationDto {
  @ApiPropertyOptional({ description: 'Faqat shu ombordagi qoldiqni hisobga olish' })
  @IsOptional()
  @Transform(({ value }) => (value === undefined || value === '' ? undefined : Number(value)))
  @IsInt({ message: "Ombor ID butun son bo'lishi kerak" })
  warehouseId?: number;

  @ApiPropertyOptional({ enum: STOCK_LEVELS, description: "Qoldiq darajasi bo'yicha filtr" })
  @IsOptional()
  @IsIn(STOCK_LEVELS, { message: "Qoldiq darajasi KRITIK, KAM yoki YETARLI bo'lishi kerak" })
  stockLevel?: StockLevel;
}

/** `GET /stock/summary` so'rov parametrlari. */
export class StockSummaryQueryDto {
  @ApiPropertyOptional({ description: "Daraja hisobini faqat shu ombor bo'yicha olish" })
  @IsOptional()
  @Transform(({ value }) => (value === undefined || value === '' ? undefined : Number(value)))
  @IsInt({ message: "Ombor ID butun son bo'lishi kerak" })
  warehouseId?: number;
}
