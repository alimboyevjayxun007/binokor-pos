import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsDateString, IsInt, IsOptional, Min } from 'class-validator';

/** `GET /reports/sales` so'rov parametrlari (brief 6-bo'lim + topshiriq). */
export class SalesQueryDto {
  @ApiPropertyOptional({ example: '2026-01-01', description: 'YYYY-MM-DD' })
  @IsOptional()
  @IsDateString({ strict: true }, { message: "Sana formati YYYY-MM-DD bo'lishi kerak" })
  from?: string;

  @ApiPropertyOptional({ example: '2026-10-14', description: 'YYYY-MM-DD' })
  @IsOptional()
  @IsDateString({ strict: true }, { message: "Sana formati YYYY-MM-DD bo'lishi kerak" })
  to?: string;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt({ message: "warehouseId butun son bo'lishi kerak" })
  @Min(1)
  warehouseId?: number;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt({ message: "categoryId butun son bo'lishi kerak" })
  @Min(1)
  categoryId?: number;
}
