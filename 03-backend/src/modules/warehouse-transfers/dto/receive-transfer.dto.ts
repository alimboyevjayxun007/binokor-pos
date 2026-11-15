import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray, IsInt, IsNumber, IsOptional, Min, ValidateNested,
} from 'class-validator';

/**
 * Bitta qator uchun qabul qilingan miqdor. Berilmagan `product_id` uchun
 * (`CreateTransferDto.items` dagi barcha qator kiritilishi shart emas)
 * TO'LIQ yuborilgan miqdor qabul qilingan deb hisoblanadi.
 */
export class ReceiveTransferItemDto {
  @IsInt({ message: "Mahsulot ID butun son bo'lishi kerak" })
  product_id: number;

  @IsNumber({}, { message: "Qabul qilingan miqdor son bo'lishi kerak" })
  @Min(0, { message: "Qabul qilingan miqdor manfiy bo'lishi mumkin emas" })
  received_quantity: number;
}

/** `PATCH /warehouse-transfers/:id/receive` tanasi — RET-06. */
export class ReceiveTransferDto {
  @ApiPropertyOptional({ type: [ReceiveTransferItemDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReceiveTransferItemDto)
  items?: ReceiveTransferItemDto[];
}
