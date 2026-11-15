import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsISO8601, IsOptional, IsString, Min } from 'class-validator';
import { PaginationDto } from '../../../common/index.js';

/** `GET /audit-logs` filtrlari — faqat ADMIN (SYS-02). */
export class QueryAuditLogDto extends PaginationDto {
  @ApiPropertyOptional({ description: 'Foydalanuvchi ID bo\'yicha filtr' })
  @IsOptional()
  @Transform(({ value }) => (value === undefined || value === '' ? undefined : Number(value)))
  @IsInt({ message: "user_id butun son bo'lishi kerak" })
  @Min(1)
  user_id?: number;

  @ApiPropertyOptional({ description: "Harakat turi, masalan CREATE, UPDATE, DELETE, LOGIN_SUCCESS, LOGIN_FAILED" })
  @IsOptional()
  @IsString()
  action?: string;

  @ApiPropertyOptional({ description: "Modul/jadval nomi, masalan products, orders, auth" })
  @IsOptional()
  @IsString()
  entity?: string;

  @ApiPropertyOptional({
    description:
      "Aynan shu yozuv (masalan mahsulot) ID'si — 'entity' bilan birga " +
      "berilganda \"42-mahsulotning butun o'zgarish tarixi\" so'rovini " +
      "bitta so'rovda, SQL darajasida (idx_audit_logs_entity_created indeksi " +
      "orqali) qaytaradi (soha mutaxassisi auditi, A++ 2-band).",
  })
  @IsOptional()
  @IsString()
  entity_id?: string;

  @ApiPropertyOptional({ description: 'Shu sanadan (ISO 8601) boshlab' })
  @IsOptional()
  @IsISO8601({}, { message: "from sanasi ISO 8601 formatida bo'lishi kerak" })
  from?: string;

  @ApiPropertyOptional({ description: 'Shu sanagacha (ISO 8601)' })
  @IsOptional()
  @IsISO8601({}, { message: "to sanasi ISO 8601 formatida bo'lishi kerak" })
  to?: string;

  @ApiPropertyOptional({ enum: ['id', 'created_at'], default: 'created_at' })
  @IsOptional()
  @IsIn(['id', 'created_at'])
  override sortBy?: string = 'created_at';
}
