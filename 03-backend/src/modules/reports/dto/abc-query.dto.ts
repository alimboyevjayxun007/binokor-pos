import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn, IsInt, IsNumber, IsOptional, Max, Min, registerDecorator, type ValidationOptions,
} from 'class-validator';

export const ABC_DIMENSIONS = ['product', 'category', 'customer'] as const;
export const ABC_METRICS = ['revenue', 'profit', 'quantity'] as const;
export type AbcDimension = (typeof ABC_DIMENSIONS)[number];
export type AbcMetric = (typeof ABC_METRICS)[number];

/** `true` only for a real calendar day written exactly as `YYYY-MM-DD` (no time part, no 2026-02-30). */
export function isRealIsoDate(value: unknown): boolean {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function IsRealIsoDate(options?: ValidationOptions) {
  return (target: object, propertyName: string) => {
    registerDecorator({
      name: 'isRealIsoDate',
      target: target.constructor,
      propertyName,
      options,
      validator: { validate: isRealIsoDate },
    });
  };
}

const toNumber = ({ value }: { value: unknown }) => (value === undefined || value === '' ? undefined : Number(value));

/** `GET /reports/abc` query parameters (ADR-17). */
export class AbcQueryDto {
  @ApiProperty({ enum: ABC_DIMENSIONS })
  @IsIn(ABC_DIMENSIONS, { message: "dimension product, category yoki customer bo'lishi kerak" })
  dimension!: AbcDimension;

  @ApiProperty({ enum: ABC_METRICS })
  @IsIn(ABC_METRICS, { message: "metric revenue, profit yoki quantity bo'lishi kerak" })
  metric!: AbcMetric;

  @ApiProperty({ example: '2026-01-01', description: 'YYYY-MM-DD (Asia/Tashkent)' })
  @IsRealIsoDate({ message: "Sana haqiqiy kun bo'lib, YYYY-MM-DD formatida bo'lishi kerak" })
  from!: string;

  @ApiProperty({ example: '2026-12-31', description: 'YYYY-MM-DD (Asia/Tashkent), inclusive' })
  @IsRealIsoDate({ message: "Sana haqiqiy kun bo'lib, YYYY-MM-DD formatida bo'lishi kerak" })
  to!: string;

  @ApiPropertyOptional({ example: 80, default: 80 })
  @IsOptional()
  @Transform(toNumber)
  @IsNumber({}, { message: "aShare son bo'lishi kerak" })
  @Min(0.01)
  @Max(100)
  aShare?: number;

  @ApiPropertyOptional({ example: 95, default: 95 })
  @IsOptional()
  @Transform(toNumber)
  @IsNumber({}, { message: "bShare son bo'lishi kerak" })
  @Min(0.01)
  @Max(100)
  bShare?: number;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @Transform(toNumber)
  @IsInt({ message: "warehouseId butun son bo'lishi kerak" })
  @Min(1)
  warehouseId?: number;
}
