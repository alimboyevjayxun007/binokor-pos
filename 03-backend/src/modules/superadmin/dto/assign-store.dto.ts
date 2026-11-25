import { ApiProperty } from '@nestjs/swagger';
import { IsInt } from 'class-validator';

/** SA-04 — `POST /superadmin/users/:id/stores`. */
export class AssignStoreDto {
  @ApiProperty({ example: 1 })
  @IsInt({ message: "Do'kon ID si butun son bo'lishi kerak" })
  store_id: number;
}
