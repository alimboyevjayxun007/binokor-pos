import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize, IsArray, IsEnum, IsInt, IsNumber, IsOptional, IsPositive, IsString, Min,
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
  @IsString()
  from?: string;

  @ApiPropertyOptional({ example: '2026-12-31', description: 'Tugash sanasi (YYYY-MM-DD)' })
  @IsOptional()
  @IsString()
  to?: string;
}
