import { ApiProperty, ApiPropertyOptional, PartialType, OmitType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean, IsInt, IsNumber, IsObject, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength,
} from 'class-validator';
import { PaginationDto } from '../../../common/index.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** `POST /superadmin/tariffs` (ADR-15). `null` for a limit means unlimited. */
export class CreateTariffDto {
  @ApiProperty({ example: 'business', description: "Noyob kod (keyin o'zgarmaydi)" })
  @IsString()
  @Matches(/^[a-z0-9][a-z0-9_-]{1,49}$/, { message: "Kod kichik harf, raqam, '-' yoki '_' dan iborat (2-50 belgi) bo'lishi kerak" })
  code: string;

  @ApiProperty({ example: 'Biznes' })
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  @Transform(trim)
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiProperty({ example: 299000, description: "So'm (UZS)" })
  @IsNumber({ maxDecimalPlaces: 2 }, { message: "Narx son bo'lishi kerak (ko'pi bilan 2 xona)" })
  @Min(0)
  @Max(999_999_999_999)
  price: number;

  @ApiProperty({ example: 30 })
  @IsInt()
  @Min(1)
  @Max(3650)
  period_days: number;

  @ApiPropertyOptional({ example: 0, default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(365)
  trial_days?: number;

  @ApiPropertyOptional({ nullable: true, description: 'null = cheksiz' })
  @IsOptional()
  @IsInt()
  @Min(1)
  max_users?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  max_warehouses?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  max_products?: number | null;

  @ApiPropertyOptional({ example: { reports_abc: true } })
  @IsOptional()
  @IsObject()
  features?: Record<string, unknown>;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  sort_order?: number;
}

/** `PATCH /superadmin/tariffs/:id` — everything but `code` (the code never changes). */
export class UpdateTariffDto extends PartialType(OmitType(CreateTariffDto, ['code'] as const)) {}

/** `PATCH /superadmin/tariffs/:id/active`. */
export class SetTariffActiveDto {
  @ApiProperty()
  @IsBoolean({ message: "is_active true/false bo'lishi kerak" })
  is_active: boolean;
}

/** `GET /superadmin/tariffs`. */
export class QueryTariffDto extends PaginationDto {
  @ApiPropertyOptional({ description: 'Faol/nofaol bo\'yicha filtr' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  isActive?: boolean;
}
