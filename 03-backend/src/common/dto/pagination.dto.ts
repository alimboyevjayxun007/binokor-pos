import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

/**
 * Barcha ro'yxat endpointlari uchun umumiy so'rov parametrlari
 * (brief 6-bo'lim oxiri).
 */
export class PaginationDto {
  @ApiPropertyOptional({ default: 1, minimum: 1, description: 'Sahifa raqami' })
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt({ message: "Sahifa raqami butun son bo'lishi kerak" })
  @Min(1, { message: "Sahifa raqami 1 dan kichik bo'lishi mumkin emas" })
  page?: number = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 200, description: 'Sahifadagi yozuvlar soni' })
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt({ message: "Limit butun son bo'lishi kerak" })
  @Min(1, { message: "Limit 1 dan kichik bo'lishi mumkin emas" })
  @Max(200, { message: "Limit 200 dan katta bo'lishi mumkin emas" })
  limit?: number = 20;

  @ApiPropertyOptional({ description: 'Qidiruv matni' })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  search?: string;

  @ApiPropertyOptional({ description: 'Saralash ustuni' })
  @IsOptional()
  @IsString()
  sortBy?: string;

  @ApiPropertyOptional({ enum: ['ASC', 'DESC'], default: 'DESC' })
  @IsOptional()
  @IsIn(['ASC', 'DESC'], { message: "Saralash yo'nalishi ASC yoki DESC bo'lishi kerak" })
  sortOrder?: 'ASC' | 'DESC' = 'DESC';

  get skip(): number {
    return ((this.page ?? 1) - 1) * (this.limit ?? 20);
  }
}

export interface ListMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/** Ro'yxat javobini brief 6-bo'limidagi shaklga keltiradi. */
export function paginated<T>(rows: T[], total: number, dto: PaginationDto): { data: T[]; meta: ListMeta } {
  const page = dto.page ?? 1;
  const limit = dto.limit ?? 20;
  return {
    data: rows,
    meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
}
