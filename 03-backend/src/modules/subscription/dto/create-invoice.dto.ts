import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Min } from 'class-validator';

/** `POST /subscription/invoices`. */
export class CreateInvoiceDto {
  @ApiProperty({ example: 2, description: 'Faol tarif ID' })
  @IsInt({ message: "tariff_id butun son bo'lishi kerak" })
  @Min(1)
  tariff_id: number;
}
