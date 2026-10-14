import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional } from 'class-validator';
import { PaginationDto } from '../../../common/index.js';
import type { StockLevel } from '../../../common/index.js';

export class QueryProductDto extends PaginationDto {
  @ApiPropertyOptional({ example: 1, description: "Kategoriya bo'yicha filtr (ichki kategoriyalar bilan)" })
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt({ message: "Kategoriya ID si butun son bo'lishi kerak" })
  categoryId?: number;

  @ApiPropertyOptional({ example: 1, description: "Yetkazib beruvchi bo'yicha filtr" })
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt({ message: "Yetkazib beruvchi ID si butun son bo'lishi kerak" })
  supplierId?: number;

  @ApiPropertyOptional({ description: "Faol/nofaol mahsulotlar bo'yicha filtr" })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean({ message: "isActive true/false bo'lishi kerak" })
  isActive?: boolean;

  @ApiPropertyOptional({ enum: ['KRITIK', 'KAM', 'YETARLI'], description: "Qoldiq holati bo'yicha filtr" })
  @IsOptional()
  @IsIn(['KRITIK', 'KAM', 'YETARLI'], { message: "stockLevel KRITIK, KAM yoki YETARLI bo'lishi kerak" })
  stockLevel?: StockLevel;
}
