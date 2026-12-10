import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsPositive, IsString, Matches, MaxLength } from 'class-validator';

/** Trims strings; an empty string becomes `null` (clears the field). */
function trimToNull({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/** `PATCH /store/requisites` — `null` or `""` clears a field, an absent field stays unchanged. */
export class UpdateStoreRequisitesDto {
  @ApiPropertyOptional({ example: '"Binokor Savdo" MChJ', nullable: true, maxLength: 200 })
  @IsOptional()
  @Transform(trimToNull)
  @IsString({ message: "Rasmiy nomi matn bo'lishi kerak" })
  @MaxLength(200, { message: "Rasmiy nomi 200 belgidan oshmasligi kerak" })
  legal_name?: string | null;

  @ApiPropertyOptional({
    example: '123456789', nullable: true,
    description: "STIR (yuridik shaxs, 9 raqam) yoki JSHSHIR (yakka tadbirkor, 14 raqam)",
  })
  @IsOptional()
  @Transform(trimToNull)
  @Matches(/^(\d{9}|\d{14})$/, { message: "STIR 9 raqamdan yoki JSHSHIR 14 raqamdan iborat bo'lishi kerak" })
  inn?: string | null;

  @ApiPropertyOptional({ example: "Toshkent sh., Chilonzor tumani, Bunyodkor ko'chasi 1", nullable: true, maxLength: 500 })
  @IsOptional()
  @Transform(trimToNull)
  @IsString({ message: "Manzil matn bo'lishi kerak" })
  @MaxLength(500, { message: "Manzil 500 belgidan oshmasligi kerak" })
  address?: string | null;

  @ApiPropertyOptional({ example: '+998 71 200-00-00', nullable: true, maxLength: 20 })
  @IsOptional()
  @Transform(trimToNull)
  @Matches(/^\+?[\d\s()-]{5,20}$/, { message: "Telefon raqami faqat raqam, bo'sh joy, (, ), - va boshida + dan iborat bo'lishi kerak" })
  @MaxLength(20, { message: "Telefon 20 belgidan oshmasligi kerak" })
  phone?: string | null;
}

/** `GET /config/receipt` */
export class ReceiptConfigQueryDto {
  @ApiPropertyOptional({ example: 3, description: "ADR-13 — fiskal modul, zavod raqami va qog'oz kengligi shu kassadan" })
  @IsOptional()
  @Transform(({ value }) => (value === undefined || value === '' ? undefined : Number(value)))
  @IsInt({ message: "Kassa ID butun son bo'lishi kerak" })
  @IsPositive({ message: "Kassa ID musbat bo'lishi kerak" })
  cashRegisterId?: number;
}
