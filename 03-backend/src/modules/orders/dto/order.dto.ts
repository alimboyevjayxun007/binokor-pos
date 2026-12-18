import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize, IsArray, IsBoolean, IsDateString, IsEnum, IsInt, IsNumber, IsOptional, IsPositive, IsString, Min,
  ValidateNested,
} from 'class-validator';
import { OrderStatus, PaymentMethod, PaymentStatus } from '../../../database/entities/enums.js';
import { PaginationDto } from '../../../common/index.js';

/** Sotuv savatidagi bitta qator */
export class CreateOrderItemDto {
  @ApiProperty({ example: 1 })
  @IsInt({ message: "Mahsulot ID butun son bo'lishi kerak" })
  @IsPositive({ message: "Mahsulot ID musbat bo'lishi kerak" })
  product_id: number;

  @ApiProperty({ example: 10 })
  @IsNumber({}, { message: "Miqdor son bo'lishi kerak" })
  @IsPositive({ message: "Miqdor noldan katta bo'lishi kerak" })
  quantity: number;

  /**
   * RET-01 — kassir TANLAGAN sotuv birligi (masalan "qop"). Berilmasa
   * mahsulotning bazaviy birligi (`products.base_unit_id`) ishlatiladi —
   * eski mijozlar/mobil ilovalar uchun orqaga moslik (regress yo'q).
   */
  @ApiPropertyOptional({ example: 5, description: "Tanlangan birlik ID (berilmasa bazaviy birlik)" })
  @IsOptional()
  @IsInt({ message: "Birlik ID butun son bo'lishi kerak" })
  @IsPositive({ message: "Birlik ID musbat bo'lishi kerak" })
  unit_id?: number;

  /** Berilmasa — mahsulotning joriy `sale_price`i olinadi (brief 5-bo'lim, 5-qoida) */
  @ApiPropertyOptional({ example: 125000 })
  @IsOptional()
  @IsNumber({}, { message: "Narx son bo'lishi kerak" })
  @Min(0, { message: "Narx manfiy bo'lishi mumkin emas" })
  unit_price?: number;
}

/** Sotuv yaratilgan payt kiritiladigan dastlabki to'lov (ixtiyoriy) */
export class CreateOrderPaymentDto {
  @ApiProperty({ example: 500000 })
  @IsNumber({}, { message: "To'lov summasi son bo'lishi kerak" })
  @IsPositive({ message: "To'lov summasi noldan katta bo'lishi kerak" })
  amount: number;

  @ApiProperty({ enum: PaymentMethod })
  @IsEnum(PaymentMethod, { message: "Bunday to'lov usuli mavjud emas" })
  method: PaymentMethod;
}

/** `POST /orders` — brief 5-bo'lim, 1-5 qoidalar */
export class CreateOrderDto {
  @ApiProperty({ example: 1 })
  @IsInt({ message: "Mijoz ID butun son bo'lishi kerak" })
  @IsPositive({ message: "Mijoz tanlanishi shart" })
  customer_id: number;

  @ApiProperty({ example: 1 })
  @IsInt({ message: "Ombor ID butun son bo'lishi kerak" })
  @IsPositive({ message: "Ombor tanlanishi shart" })
  warehouse_id: number;

  @ApiPropertyOptional({ example: 0 })
  @IsOptional()
  @IsNumber({}, { message: "Chegirma son bo'lishi kerak" })
  @Min(0, { message: "Chegirma manfiy bo'lishi mumkin emas" })
  discount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  note?: string;

  @ApiProperty({ type: [CreateOrderItemDto] })
  @IsArray({ message: "Savat ro'yxat ko'rinishida bo'lishi kerak" })
  @ArrayMinSize(1, { message: "Savat bo'sh — kamida bitta mahsulot qo'shing" })
  @ValidateNested({ each: true })
  @Type(() => CreateOrderItemDto)
  items: CreateOrderItemDto[];

  @ApiPropertyOptional({ type: CreateOrderPaymentDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => CreateOrderPaymentDto)
  payment?: CreateOrderPaymentDto;

  /**
   * DE-FIX band 4 (D/E-bo'lim soha mutaxassisi qabul auditi, RET-03) — bir
   * martalik qarz limiti override'i. Mijozning `debt_limit`i O'ZGARMAYDI —
   * faqat shu BITTA sotuvga limitdan oshishga ruxsat beradi.
   *
   * Faqat `ADMIN`/`MENEJER` uchun ishlaydi (`OrdersService.create`da
   * tekshiriladi — DTO darajasida rol bilmaydi). `SOTUVCHI` shu maydonni
   * yuborsa JIM E'TIBORSIZ QOLDIRILADI (403 EMAS) — bu xavfsizroq: maydon
   * mavjudligi/ruxsat qoidasi haqida qo'shimcha ma'lumot oshkor qilinmaydi,
   * natija oddiy "qarz limiti oshib ketadi" 409'dan farq qilmaydi (BRIEF.md
   * xavfsiz standart falsafasi — "aniq bo'lmagan narsa cheklanadi" bilan
   * mos: ruxsatsiz urinish shunchaki o'z holicha rad etiladi, maxsus xato
   * xabari bermaydi).
   */
  @ApiPropertyOptional({
    description:
      "Faqat ADMIN/MENEJER: qarz limitidan BITTA sotuvga oshishga ruxsat (debt_limit o'zgarmaydi). " +
      'SOTUVCHI yuborsa e\'tiborsiz qoldiriladi.',
  })
  @IsOptional()
  @IsBoolean({ message: "allow_over_limit mantiqiy (true/false) qiymat bo'lishi kerak" })
  allow_over_limit?: boolean;
}

/** `PATCH /orders/:id/status` */
export class UpdateOrderStatusDto {
  @ApiProperty({ enum: OrderStatus })
  @IsEnum(OrderStatus, { message: 'Bunday sotuv holati mavjud emas' })
  status: OrderStatus;
}

/** `POST /orders/:id/payments` */
export class AddPaymentDto {
  @ApiProperty({ example: 500000 })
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

/** `PATCH /orders/:id/delivery` — D3 (ACCEPTANCE.md, D-bo'lim) */
export class AssignDeliveryDto {
  @ApiProperty({ example: 3, description: "Yetkazuvchi xodim ID (OMBORCHI yoki ADMIN/MENEJER)" })
  @IsInt({ message: "Yetkazuvchi ID butun son bo'lishi kerak" })
  @IsPositive({ message: "Yetkazuvchi tanlanishi shart" })
  delivery_user_id: number;
}

/** `GET /orders` so'rov parametrlari (brief talabi) */
export class OrderQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: OrderStatus })
  @IsOptional()
  @IsEnum(OrderStatus, { message: 'Bunday sotuv holati mavjud emas' })
  status?: OrderStatus;

  @ApiPropertyOptional({ enum: PaymentStatus })
  @IsOptional()
  @IsEnum(PaymentStatus, { message: "Bunday to'lov holati mavjud emas" })
  paymentStatus?: PaymentStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt({ message: "Ombor ID butun son bo'lishi kerak" })
  warehouseId?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt({ message: "Foydalanuvchi ID butun son bo'lishi kerak" })
  userId?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt({ message: "Mijoz ID butun son bo'lishi kerak" })
  customerId?: number;

  @ApiPropertyOptional({ example: '2026-01-01', description: "Boshlanish sanasi (YYYY-MM-DD)" })
  @IsOptional()
  @IsDateString({}, { message: "Boshlanish sanasi ISO formatda bo'lishi kerak (YYYY-MM-DD)" })
  from?: string;

  @ApiPropertyOptional({ example: '2026-12-31', description: 'Tugash sanasi (YYYY-MM-DD)' })
  @IsOptional()
  @IsDateString({}, { message: "Tugash sanasi ISO formatda bo'lishi kerak (YYYY-MM-DD)" })
  to?: string;
}
