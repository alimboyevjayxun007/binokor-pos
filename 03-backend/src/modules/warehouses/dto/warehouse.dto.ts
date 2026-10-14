import { ApiPropertyOptional, ApiProperty, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean, IsInt, IsOptional, IsString, MaxLength, MinLength,
} from 'class-validator';
import { PaginationDto } from '../../../common/index.js';

/** Query param satrini boolean'ga aylantiradi (`?isActive=true`). */
function toBoolean({ value }: { value: unknown }): unknown {
  if (value === undefined || value === '') return undefined;
  if (typeof value === 'boolean') return value;
  return value === 'true';
}

export class CreateWarehouseDto {
  @ApiProperty({ example: 'Markaziy ombor', minLength: 2, maxLength: 120 })
  @IsString()
  @MinLength(2, { message: "Ombor nomi kamida 2 belgidan iborat bo'lishi kerak" })
  @MaxLength(120, { message: "Ombor nomi 120 belgidan oshmasligi kerak" })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  name: string;

  @ApiPropertyOptional({ example: 'Toshkent sh., Chilonzor tumani' })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  address?: string;

  @ApiPropertyOptional({ example: 1, description: 'Ombor menejeri (users.id)' })
  @IsOptional()
  @Transform(({ value }) => (value === undefined || value === null || value === '' ? value : Number(value)))
  @IsInt({ message: "Menejer ID butun son bo'lishi kerak" })
  manager_id?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  is_active?: boolean;
}

export class UpdateWarehouseDto extends PartialType(CreateWarehouseDto) {}

/** `GET /warehouses` so'rov parametrlari (brief 6-bo'lim + umumiy filtrlar). */
export class WarehouseQueryDto extends PaginationDto {
  @ApiPropertyOptional({ description: 'Faqat faol/nofaol omborlarni filtrlash' })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  isActive?: boolean;
}
