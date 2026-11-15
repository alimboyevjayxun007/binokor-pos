import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize, IsArray, IsInt, IsNumber, IsOptional, IsPositive, IsString, ValidateNested,
} from 'class-validator';

/** `POST /warehouse-transfers` qatori — bitta mahsulot va yuborilgan miqdor. */
export class CreateTransferItemDto {
  @ApiProperty({ example: 1 })
  @IsInt({ message: "Mahsulot ID butun son bo'lishi kerak" })
  product_id: number;

  @ApiProperty({ example: 50 })
  @IsNumber({}, { message: "Miqdor son bo'lishi kerak" })
  @IsPositive({ message: "Miqdor noldan katta bo'lishi kerak" })
  quantity: number;
}

/** `POST /warehouse-transfers` tanasi — RET-06: filiallararo ko'chirish. */
export class CreateTransferDto {
  @ApiProperty({ example: 1 })
  @IsInt({ message: "Jo'natuvchi ombor ID butun son bo'lishi kerak" })
  from_warehouse_id: number;

  @ApiProperty({ example: 2 })
  @IsInt({ message: "Qabul qiluvchi ombor ID butun son bo'lishi kerak" })
  to_warehouse_id: number;

  @ApiProperty({ type: [CreateTransferItemDto] })
  @IsArray()
  @ArrayMinSize(1, { message: "Kamida bitta mahsulot qatori bo'lishi kerak" })
  @ValidateNested({ each: true })
  @Type(() => CreateTransferItemDto)
  items: CreateTransferItemDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  note?: string;
}
