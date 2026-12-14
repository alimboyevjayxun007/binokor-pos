import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { SALES_CHART_RANGES, type SalesChartRange } from '../sales-chart.util.js';

/** `GET /reports/sales-chart` (ADR-14). */
export class SalesChartQueryDto {
  @ApiProperty({ enum: SALES_CHART_RANGES, example: 'month' })
  @IsIn(SALES_CHART_RANGES, { message: "range quyidagilardan biri bo'lishi kerak: month, quarter, year" })
  range: SalesChartRange;
}
