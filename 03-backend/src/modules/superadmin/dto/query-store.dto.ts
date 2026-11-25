import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional } from 'class-validator';
import { PaginationDto } from '../../../common/index.js';

/** SA-02 — `GET /superadmin/stores`: mavjud `?page&limit&search&sortBy&sortOrder` konvensiyasi + `isActive` filtri. */
export class QueryStoreDto extends PaginationDto {
  @ApiPropertyOptional({ description: "Faol/nofaol do'konlar bo'yicha filtr" })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean({ message: "isActive true/false bo'lishi kerak" })
  isActive?: boolean;
}
