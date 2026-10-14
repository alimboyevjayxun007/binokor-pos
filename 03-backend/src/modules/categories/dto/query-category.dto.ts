import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional } from 'class-validator';
import { PaginationDto } from '../../../common/index.js';

export class QueryCategoryDto extends PaginationDto {
  @ApiPropertyOptional({ description: "Faqat ildiz (ota) kategoriyalarni qaytaradi" })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean({ message: "onlyRoot true/false bo'lishi kerak" })
  onlyRoot?: boolean;
}
