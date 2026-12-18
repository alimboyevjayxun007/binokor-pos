import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsOptional, Min } from 'class-validator';
import { PaginationDto } from '../../../common/index.js';
import { SUBSCRIPTION_STATUSES, type SubscriptionStatus } from '../../../database/entities/index.js';

/** `PATCH /superadmin/stores/:id/subscription` — assign a tariff / move the period / set the status. */
export class AssignSubscriptionDto {
  @ApiPropertyOptional({ description: "Tarif ID (yangi obuna uchun majburiy)" })
  @IsOptional()
  @IsInt()
  @Min(1)
  tariff_id?: number;

  @ApiPropertyOptional({ example: '2027-01-31T23:59:59Z', description: 'Obuna tugash vaqti (ISO)' })
  @IsOptional()
  @IsDateString()
  period_end?: string;

  @ApiPropertyOptional({ enum: SUBSCRIPTION_STATUSES })
  @IsOptional()
  @IsIn(SUBSCRIPTION_STATUSES)
  status?: SubscriptionStatus;
}

/** `GET /superadmin/subscriptions`. */
export class QuerySubscriptionDto extends PaginationDto {
  @ApiPropertyOptional({ enum: SUBSCRIPTION_STATUSES })
  @IsOptional()
  @IsIn(SUBSCRIPTION_STATUSES)
  status?: SubscriptionStatus;
}

/** `GET /superadmin/payments`. */
export class QueryPaymentDto extends PaginationDto {
  @ApiPropertyOptional({ description: "Do'kon bo'yicha filtr" })
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  store_id?: number;

  @ApiPropertyOptional({ description: 'Payme holati: 1, 2, -1, -2' })
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsIn([1, 2, -1, -2])
  state?: 1 | 2 | -1 | -2;
}
