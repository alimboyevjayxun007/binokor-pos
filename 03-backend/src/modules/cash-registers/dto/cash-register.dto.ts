import {
  ApiProperty,
  ApiPropertyOptional,
  OmitType,
  PartialType,
} from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsPositive,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  Validate,
  ValidatorConstraint,
  type ValidatorConstraintInterface,
} from 'class-validator';
import { PaginationDto } from '../../../common/index.js';
import {
  PAPER_WIDTHS,
  PRINTER_CONNECTIONS,
  type PaperWidth,
  type PrinterConnection,
} from '../../../database/entities/index.js';
import { PRINTER_PORT_MAX, PRINTER_PORT_MIN, isValidPrinterHost } from '../printer-target.util.js';

const PRINTER_PORT_MESSAGE = "Printer porti 9100 dan 9109 gacha bo'lishi kerak (RAW/JetDirect)";

/** Trims strings; an empty string becomes `null` (clears the field). */
function trimToNull({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/** Query string to boolean (`?includeInactive=true`). */
function toBoolean({ value }: { value: unknown }): unknown {
  if (value === undefined || value === '') return undefined;
  if (typeof value === 'boolean') return value;
  return value === 'true';
}

@ValidatorConstraint({ name: 'printerHost', async: false })
class PrinterHostConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return typeof value === 'string' && isValidPrinterHost(value);
  }

  defaultMessage(): string {
    return "Printer manzili IPv4 (masalan 192.168.1.50) yoki host nomi bo'lishi kerak";
  }
}

/** `POST /cash-registers` */
export class CreateCashRegisterDto {
  @ApiProperty({
    example: 1,
    description: "Ombor ID si (joriy do'konga tegishli bo'lishi shart)",
  })
  @IsInt({ message: "Ombor ID butun son bo'lishi kerak" })
  @IsPositive({ message: "Ombor ID musbat bo'lishi kerak" })
  warehouse_id: number;

  @ApiProperty({
    example: 'Kassa 1',
    minLength: 1,
    maxLength: 100,
    description: 'Ombor ichida noyob',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: "Kassa nomi matn bo'lishi kerak" })
  @MinLength(1, { message: "Kassa nomi bo'sh bo'lmasligi kerak" })
  @MaxLength(100, { message: 'Kassa nomi 100 belgidan oshmasligi kerak' })
  name: string;

  @ApiPropertyOptional({ enum: PRINTER_CONNECTIONS, default: 'BROWSER' })
  @IsOptional()
  @IsIn(PRINTER_CONNECTIONS, {
    message: "Printer ulanishi BROWSER, NETWORK yoki USB bo'lishi kerak",
  })
  printer_connection?: PrinterConnection;

  @ApiPropertyOptional({
    example: '192.168.1.50',
    nullable: true,
    description: 'NETWORK uchun majburiy: IPv4 yoki host nomi',
  })
  @IsOptional()
  @Transform(trimToNull)
  @Validate(PrinterHostConstraint)
  printer_host?: string | null;

  @ApiPropertyOptional({
    example: 9100,
    nullable: true,
    description: 'NETWORK uchun, 9100-9109 (RAW/JetDirect); berilmasa 9100',
  })
  @IsOptional()
  @IsInt({ message: "Printer porti butun son bo'lishi kerak" })
  @Min(PRINTER_PORT_MIN, { message: PRINTER_PORT_MESSAGE })
  @Max(PRINTER_PORT_MAX, { message: PRINTER_PORT_MESSAGE })
  printer_port?: number | null;

  @ApiPropertyOptional({
    example: 'XP_Q260',
    nullable: true,
    description: 'USB uchun majburiy: OS printer/navbat nomi',
  })
  @IsOptional()
  @Transform(trimToNull)
  @IsString({ message: "Printer nomi matn bo'lishi kerak" })
  @MaxLength(100, { message: 'Printer nomi 100 belgidan oshmasligi kerak' })
  printer_name?: string | null;

  @ApiPropertyOptional({
    enum: PAPER_WIDTHS,
    default: 80,
    description: "Qog'oz kengligi, mm",
  })
  @IsOptional()
  @IsIn(PAPER_WIDTHS, { message: "Qog'oz kengligi 58 yoki 80 bo'lishi kerak" })
  paper_width?: PaperWidth;

  @ApiPropertyOptional({
    example: 'ZK-2024-001234',
    nullable: true,
    description: 'Kassa zavod raqami',
  })
  @IsOptional()
  @Transform(trimToNull)
  @IsString({ message: "Zavod raqami matn bo'lishi kerak" })
  @MaxLength(50, { message: 'Zavod raqami 50 belgidan oshmasligi kerak' })
  serial_number?: string | null;

  @ApiPropertyOptional({
    example: 'UZ170703100456',
    nullable: true,
    description: 'Fiskal modul raqami',
  })
  @IsOptional()
  @Transform(trimToNull)
  @IsString({ message: "Fiskal modul raqami matn bo'lishi kerak" })
  @MaxLength(50, {
    message: 'Fiskal modul raqami 50 belgidan oshmasligi kerak',
  })
  fiscal_module_number?: string | null;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean({ message: "is_active true/false bo'lishi kerak" })
  is_active?: boolean;
}

/** `PATCH /cash-registers/:id` — the warehouse of a register is fixed. */
export class UpdateCashRegisterDto extends PartialType(
  OmitType(CreateCashRegisterDto, ['warehouse_id'] as const),
) {}

/** `GET /cash-registers` */
export class CashRegisterQueryDto extends PaginationDto {
  @ApiPropertyOptional({ example: 1, description: "Ombor bo'yicha filtr" })
  @IsOptional()
  @Transform(({ value }) =>
    value === undefined || value === '' ? undefined : Number(value),
  )
  @IsInt({ message: "Ombor ID butun son bo'lishi kerak" })
  warehouseId?: number;

  @ApiPropertyOptional({
    default: false,
    description: 'Nofaol kassalarni ham qaytarish (faqat ADMIN/MENEJER)',
  })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean({ message: "includeInactive true/false bo'lishi kerak" })
  includeInactive?: boolean;
}
