import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNumber, IsOptional, IsPositive, IsString } from 'class-validator';

/** `POST /suppliers/:id/payments` tanasi — RET-05. */
export class CreateSupplierPaymentDto {
  @ApiProperty({ example: 5000000 })
  @IsNumber({}, { message: "Summa son bo'lishi kerak" })
  @IsPositive({ message: "Summa noldan katta bo'lishi kerak" })
  amount: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  note?: string;
}
