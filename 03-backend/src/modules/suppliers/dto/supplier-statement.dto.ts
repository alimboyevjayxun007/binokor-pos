import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, Matches } from 'class-validator';

/** `GET /suppliers/:id/statement` so'rov parametrlari — akt sverka davri. */
export class SupplierStatementQueryDto {
  @ApiPropertyOptional({ example: '2026-01-01' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: "Boshlanish sanasi YYYY-MM-DD ko'rinishida bo'lishi kerak" })
  from?: string;

  @ApiPropertyOptional({ example: '2026-12-31' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: "Tugash sanasi YYYY-MM-DD ko'rinishida bo'lishi kerak" })
  to?: string;
}
