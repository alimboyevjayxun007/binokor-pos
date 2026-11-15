import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayUnique, IsArray, IsBoolean, IsEnum, IsInt, IsNumber, IsOptional, IsPositive, IsString,
  Matches, Max, MaxLength, Min, MinLength, ValidateNested,
} from 'class-validator';
import { PriceType } from '../../../database/entities/enums.js';

/** RET-01 — mahsulotning bazaviy birligidan farqli bitta qo'shimcha sotuv birligi. */
export class UnitConversionInputDto {
  @ApiProperty({ example: 5, description: "Qo'shimcha birlik ID (bazaviy birlikdan farqli)" })
  @IsInt({ message: "Birlik ID butun son bo'lishi kerak" })
  @IsPositive({ message: "Birlik ID musbat bo'lishi kerak" })
  unit_id: number;

  @ApiProperty({ example: 0.05, description: 'miqdor_bazaviy = miqdor_tanlangan * factor_to_base' })
  @IsNumber({}, { message: "Koeffitsient son bo'lishi kerak" })
  @IsPositive({ message: "Koeffitsient noldan katta bo'lishi kerak" })
  factor_to_base: number;
}

/** RET-02 — mahsulotning bitta narx toifasidagi narxi. */
export class ProductPriceInputDto {
  @ApiProperty({ enum: PriceType })
  @IsEnum(PriceType, { message: 'Bunday narx toifasi mavjud emas' })
  price_type: PriceType;

  @ApiProperty({ example: 46_000 })
  @IsNumber({}, { message: "Narx son bo'lishi kerak" })
  @Min(0, { message: "Narx manfiy bo'lishi mumkin emas" })
  price: number;
}

export class CreateProductDto {
  @ApiProperty({ example: 'SEM-M400-50', minLength: 2, maxLength: 40 })
  @IsString({ message: "SKU matn bo'lishi kerak" })
  @MinLength(2, { message: "SKU kamida 2 belgidan iborat bo'lishi kerak" })
  @MaxLength(40, { message: "SKU 40 belgidan oshmasligi kerak" })
  @Matches(/^[A-Z0-9-]+$/i, { message: "SKU faqat lotin harf, raqam va chiziqchadan iborat bo'lishi kerak" })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  sku: string;

  @ApiProperty({ example: 'Sement M400 50kg qop', minLength: 2, maxLength: 180 })
  @IsString({ message: "Nomi matn bo'lishi kerak" })
  @MinLength(2, { message: "Nomi kamida 2 belgidan iborat bo'lishi kerak" })
  @MaxLength(180, { message: "Nomi 180 belgidan oshmasligi kerak" })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  name: string;

  @ApiProperty({ example: 1 })
  @IsInt({ message: "Kategoriya ID si butun son bo'lishi kerak" })
  category_id: number;

  @ApiProperty({ example: 1 })
  @IsInt({ message: "O'lchov birligi ID si butun son bo'lishi kerak" })
  unit_id: number;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @IsInt({ message: "Yetkazib beruvchi ID si butun son bo'lishi kerak" })
  supplier_id?: number;

  @ApiProperty({ example: 48000, description: "Tannarx (so'm)" })
  @IsNumber({}, { message: "Tannarx son bo'lishi kerak" })
  @Min(0, { message: "Tannarx 0 dan kichik bo'lishi mumkin emas" })
  purchase_price: number;

  @ApiProperty({ example: 52000, description: "Sotuv narxi (so'm)" })
  @IsNumber({}, { message: "Sotuv narxi son bo'lishi kerak" })
  @Min(0, { message: "Sotuv narxi 0 dan kichik bo'lishi mumkin emas" })
  sale_price: number;

  @ApiProperty({ example: 50, description: 'Kritik qoldiq chegarasi (bitta ombor uchun)' })
  @IsNumber({}, { message: "Kritik qoldiq son bo'lishi kerak" })
  @Min(0, { message: "Kritik qoldiq 0 dan kichik bo'lishi mumkin emas" })
  min_stock: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString({ message: "Izoh matn bo'lishi kerak" })
  description?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean({ message: "is_active true/false bo'lishi kerak" })
  is_active?: boolean;

  /** RET-01 — berilmasa `unit_id` bilan bir xil (konvertatsiyasiz mahsulot, regress yo'q). */
  @ApiPropertyOptional({ example: 6, description: "Bazaviy birlik ID (berilmasa unit_id)" })
  @IsOptional()
  @IsInt({ message: "Bazaviy birlik ID butun son bo'lishi kerak" })
  base_unit_id?: number;

  /** RET-01 — bazaviy birlikdan farqli qo'shimcha sotuv birliklari (masalan "qop"). */
  @ApiPropertyOptional({ type: [UnitConversionInputDto] })
  @IsOptional()
  @IsArray({ message: "unit_conversions ro'yxat bo'lishi kerak" })
  @ArrayUnique((c: UnitConversionInputDto) => c.unit_id, { message: "Har bir birlik faqat bir marta ko'rsatilishi kerak" })
  @ValidateNested({ each: true })
  @Type(() => UnitConversionInputDto)
  unit_conversions?: UnitConversionInputDto[];

  /** RET-02 — narx toifalari (CHAKANA/USTA/ULGURJI). Topilmagan toifa uchun `sale_price` fallback. */
  @ApiPropertyOptional({ type: [ProductPriceInputDto] })
  @IsOptional()
  @IsArray({ message: "prices ro'yxat bo'lishi kerak" })
  @ArrayUnique((p: ProductPriceInputDto) => p.price_type, { message: "Har bir narx toifasi faqat bir marta ko'rsatilishi kerak" })
  @ValidateNested({ each: true })
  @Type(() => ProductPriceInputDto)
  prices?: ProductPriceInputDto[];

  /**
   * POS-04 (ACCEPTANCE.md, E-bo'lim) — O'zbekiston MXIK/IKPU kodi.
   * MAJBURIY EMAS (seed'da hali yo'q, qo'lda to'ldiriladi), lekin
   * BERILSA aniq 17 raqam bo'lishi SHART (`tasnif.soliq.uz` formati).
   */
  @ApiPropertyOptional({ example: '06601001001000000', description: 'MXIK/IKPU kodi — aniq 17 raqam' })
  @IsOptional()
  @Matches(/^\d{17}$/, { message: 'MXIK kodi aniq 17 raqamdan iborat bo\'lishi kerak' })
  mxik_code?: string;

  /** POS-04 — o'ram birligi kodi (ixtiyoriy, fiskal chek rekviziti). */
  @ApiPropertyOptional({ example: '1345930', maxLength: 10 })
  @IsOptional()
  @IsString({ message: "O'ram kodi matn bo'lishi kerak" })
  @MaxLength(10, { message: "O'ram kodi 10 belgidan oshmasligi kerak" })
  package_code?: string;

  /**
   * POS-04 — QQS stavkasi (foiz). Berilmasa `ProductsService.create`
   * standart qiymatni (`config.tax.defaultVatPercent`, hozir 12%) qo'llaydi.
   * `0` — QQSsiz ("ozod") tovar.
   */
  @ApiPropertyOptional({ example: 12, description: "QQS stavkasi (%). 0 — QQSsiz ('ozod') tovar" })
  @IsOptional()
  @IsNumber({}, { message: "QQS stavkasi son bo'lishi kerak" })
  @Min(0, { message: "QQS stavkasi manfiy bo'lishi mumkin emas" })
  @Max(100, { message: "QQS stavkasi 100% dan oshmasligi kerak" })
  vat_percent?: number;

  /**
   * POS-04 — `true` (standart): `sale_price` QQSni o'z ichiga oladi
   * ("ichidan"). `false` — QQS narxga ustidan qo'shiladi.
   */
  @ApiPropertyOptional({ default: true, description: "true — narx QQS bilan (ichidan, standart)" })
  @IsOptional()
  @IsBoolean({ message: "price_includes_vat true/false bo'lishi kerak" })
  price_includes_vat?: boolean;

  /**
   * POS-01 (ACCEPTANCE.md, E-bo'lim) — termal skanerdan o'qiladigan tashqi
   * shtrix-kod. MAJBURIY EMAS, lekin BERILSA boshqa mahsulot bilan
   * TAKRORLANMASLIGI kerak (`21-barcode.sql` qisman UNIQUE indeksi +
   * `ProductsService.create/update` oldindan tekshiruvi — aniq 409).
   */
  @ApiPropertyOptional({ example: '4780123456789', maxLength: 64, description: 'Shtrix-kod (EAN-8/13, UPC)' })
  @IsOptional()
  @IsString({ message: "Shtrix-kod matn bo'lishi kerak" })
  @MaxLength(64, { message: "Shtrix-kod 64 belgidan oshmasligi kerak" })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  barcode?: string;
}
