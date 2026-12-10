import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsNumber, IsOptional, IsPositive, Min } from 'class-validator';
import { PaginationDto } from '../../../common/index.js';

/** `POST /cash-shifts` — smenani ochish. */
export class OpenCashShiftDto {
  @ApiProperty({ example: 1, description: 'Ombor ID si' })
  @IsInt({ message: "Ombor ID butun son bo'lishi kerak" })
  @IsPositive({ message: "Ombor ID musbat bo'lishi kerak" })
  warehouse_id: number;

  @ApiPropertyOptional({ example: 500_000, description: "Smena boshidagi naqd summa (kassadagi boshlang'ich pul)" })
  @IsOptional()
  @IsNumber({}, { message: "Boshlang'ich summa son bo'lishi kerak" })
  @Min(0, { message: "Boshlang'ich summa manfiy bo'lishi mumkin emas" })
  starting_cash?: number;

  @ApiPropertyOptional({
    example: 3,
    description: "ADR-13 — kassa ID si. Omborda faol kassa bo'lsa majburiy, bo'lmasa berilmaydi",
  })
  @IsOptional()
  @IsInt({ message: "Kassa ID butun son bo'lishi kerak" })
  @IsPositive({ message: "Kassa ID musbat bo'lishi kerak" })
  cash_register_id?: number;
}

/** `PATCH /cash-shifts/:id/close` — smenani yopish (Z-hisobot). */
export class CloseCashShiftDto {
  @ApiProperty({ example: 480_000, description: 'Kassir sanagan haqiqiy naqd summa' })
  @IsNumber({}, { message: "Haqiqiy summa son bo'lishi kerak" })
  @Min(0, { message: "Haqiqiy summa manfiy bo'lishi mumkin emas" })
  actual_cash: number;
}

/**
 * `GET /cash-shifts` (tarix) so'rov filtrlari — NACHALNIK TUZATISHI.
 *
 * ILGARI kontroller `@Query() dto: PaginationDto` BILAN BIR QATORDA
 * alohida `@Query('warehouseId')`/`@Query('status')` parametrlarini
 * qabul qilardi. Nest bitta metodda BIRDAN ORTIQ `@Query()` chaqirilsa,
 * KALITSIZ `@Query()`ga BUTUN `request.query` obyektini (boshqa
 * kalitlar bilan birga) beradi — global `ValidationPipe`
 * (`forbidNonWhitelisted: true`) esa `PaginationDto`da E'LON QILINMAGAN
 * `warehouseId`/`status` maydonlarini ko'rib, HAQIQIY filtr bilan
 * so'ralganda 400 bilan rad etardi (loyihada BOSHQA barcha ro'yxat
 * endpointlari — `QueryProductDto`, `QueryAuditLogDto`, `SalesQueryDto`
 * — AYNAN shu sababli filtrlarini BITTA DTOga jamlagan, cash-shifts esa
 * bu naqshdan chetga chiqgan edi). Endi filtr maydonlari shu DTOga
 * ko'chirildi, kontrollerda BITTA `@Query() dto` qoladi.
 */
export class CashShiftQueryDto extends PaginationDto {
  @ApiPropertyOptional({ example: 1, description: "Ombor bo'yicha filtr" })
  @IsOptional()
  @Transform(({ value }) => (value === undefined || value === '' ? undefined : Number(value)))
  @IsInt({ message: "Ombor ID butun son bo'lishi kerak" })
  warehouseId?: number;

  @ApiPropertyOptional({ enum: ['OCHIQ', 'YOPIQ'], description: "Holat bo'yicha filtr" })
  @IsOptional()
  @IsIn(['OCHIQ', 'YOPIQ'], { message: "status OCHIQ yoki YOPIQ bo'lishi kerak" })
  status?: 'OCHIQ' | 'YOPIQ';
}
