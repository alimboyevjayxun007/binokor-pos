import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsInt, IsOptional } from 'class-validator';
import { PaginationDto } from '../../../common/index.js';
import { SupplyStatus } from '../../../database/entities/enums.js';

/** `GET /supplies` so'rov parametrlari. */
export class QuerySupplyDto extends PaginationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  supplierId?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  warehouseId?: number;

  @ApiPropertyOptional({ enum: SupplyStatus })
  @IsOptional()
  @IsEnum(SupplyStatus)
  status?: SupplyStatus;
}
