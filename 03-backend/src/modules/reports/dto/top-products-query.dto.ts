import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsDateString, IsInt, IsOptional, Max, Min } from 'class-validator';

/**
 * `GET /reports/top-products` so'rov parametrlari (ACCEPTANCE.md, B-bo'lim —
 * "To'liq API ruxsat matritsasi": brief talab qiladi, kodda yo'q edi).
 */
export class TopProductsQueryDto {
  @ApiPropertyOptional({ example: '2026-01-01', description: 'YYYY-MM-DD' })
  @IsOptional()
  @IsDateString({ strict: true }, { message: "Sana formati YYYY-MM-DD bo'lishi kerak" })
  from?: string;

  @ApiPropertyOptional({ example: '2026-10-14', description: 'YYYY-MM-DD' })
  @IsOptional()
  @IsDateString({ strict: true }, { message: "Sana formati YYYY-MM-DD bo'lishi kerak" })
  to?: string;

  @ApiPropertyOptional({ example: 10, default: 10, description: 'Nechta mahsulot qaytarilsin (1-50)' })
  @IsOptional()
  @Transform(({ value }) => (value === undefined || value === '' ? undefined : Number(value)))
  @IsInt({ message: "limit butun son bo'lishi kerak" })
  @Min(1, { message: 'limit kamida 1 bo\'lishi kerak' })
  @Max(50, { message: "limit 50 dan oshmasligi kerak" })
  limit?: number;
}
