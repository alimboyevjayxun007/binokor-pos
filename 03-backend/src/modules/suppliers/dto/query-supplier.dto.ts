import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional } from 'class-validator';
import { PaginationDto } from '../../../common/index.js';

export class QuerySupplierDto extends PaginationDto {
  @ApiPropertyOptional({ description: "Faol/nofaol yetkazib beruvchilar bo'yicha filtr" })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean({ message: "isActive true/false bo'lishi kerak" })
  isActive?: boolean;
}
