import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean, IsEmail, IsEnum, IsInt, IsNotEmpty, IsNumber, IsOptional, IsPositive, IsString,
  Matches, MaxLength, Min, MinLength, ValidateIf,
} from 'class-validator';
import { CustomerType, PaymentMethod, PriceType } from '../../../database/entities/enums.js';
import { PaginationDto } from '../../../common/index.js';

/** Brief 4.9 — mijoz yaratish shartlari */
export class CreateCustomerDto {
  @ApiProperty({ example: 'Alimboyev Jayxun' })
  @IsString()
  @MinLength(2, { message: "F.I.Sh./nomi kamida 2 belgidan iborat bo'lishi kerak" })
  @MaxLength(150, { message: "F.I.Sh./nomi 150 belgidan oshmasligi kerak" })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  full_name: string;

  @ApiPropertyOptional({ enum: CustomerType, default: CustomerType.JISMONIY })
  @IsOptional()
  @IsEnum(CustomerType, { message: 'Bunday mijoz turi mavjud emas' })
  type?: CustomerType;

  @ApiPropertyOptional({ example: '+998901234567' })
  @IsOptional()
  @Matches(/^\+998\d{9}$/, { message: "Telefon raqami +998XXXXXXXXX ko'rinishida bo'lishi kerak" })
  phone?: string;

  @ApiPropertyOptional({ example: 'mijoz@example.com' })
  @IsOptional()
  @IsEmail({}, { message: "Email formati noto'g'ri" })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  email?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  address?: string;

  /**
   * YURIDIK mijozlar uchun INN majburiy (9 raqam) — brief talabi.
   * JISMONIY mijozlar uchun bu maydon umuman tekshirilmaydi.
   */
  @ApiPropertyOptional({ example: '123456789', description: 'Yuridik shaxs uchun majburiy, 9 raqam' })
  @ValidateIf((dto: CreateCustomerDto) => dto.type === CustomerType.YURIDIK)
  @IsNotEmpty({ message: 'Yuridik shaxs uchun INN majburiy' })
  @Matches(/^\d{9}$/, { message: 'Yuridik shaxs uchun INN majburiy' })
  inn?: string;

  /** RET-02 — mijoz narx toifasi (sotuvda narx avtomatik shunga moslanadi). */
  @ApiPropertyOptional({ enum: PriceType, default: PriceType.CHAKANA })
  @IsOptional()
  @IsEnum(PriceType, { message: 'Bunday narx toifasi mavjud emas' })
  price_type?: PriceType;

  /** RET-03 — kredit limiti. `0`/berilmagan = limitsiz. */
  @ApiPropertyOptional({ example: 5_000_000, description: '0 = limitsiz' })
  @IsOptional()
  @IsNumber({}, { message: "Qarz limiti son bo'lishi kerak" })
  @Min(0, { message: "Qarz limiti manfiy bo'lishi mumkin emas" })
  debt_limit?: number;

  /** RET-03 — nasiya to'lov muddati (kun). Berilmasa standart 15 kun. */
  @ApiPropertyOptional({ example: 15, default: 15 })
  @IsOptional()
  @IsInt({ message: "To'lov muddati butun son (kun) bo'lishi kerak" })
  @IsPositive({ message: "To'lov muddati noldan katta bo'lishi kerak" })
  default_payment_days?: number;
}

export class UpdateCustomerDto extends PartialType(CreateCustomerDto) {}

/** `GET /customers` so'rov parametrlari (brief talabi) */
export class CustomerQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: CustomerType })
  @IsOptional()
  @IsEnum(CustomerType, { message: 'Bunday mijoz turi mavjud emas' })
  type?: CustomerType;

  @ApiPropertyOptional({ description: "Faqat qarzdor mijozlar", default: false })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  onlyDebtors?: boolean;
}

/**
 * RET-04 — `POST /customers/:id/payments`: umumiy to'lov, eng eski
 * to'lanmagan buyurtmalarni FIFO tartibida ketma-ket yopadi
 * (`CustomersService.payDebt`).
 */
export class CustomerPaymentDto {
  @ApiProperty({ example: 500_000 })
  @IsNumber({}, { message: "To'lov summasi son bo'lishi kerak" })
  @IsPositive({ message: "To'lov summasi noldan katta bo'lishi kerak" })
  amount: number;

  @ApiProperty({ enum: PaymentMethod })
  @IsEnum(PaymentMethod, { message: "Bunday to'lov usuli mavjud emas" })
  method: PaymentMethod;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  note?: string;
}
