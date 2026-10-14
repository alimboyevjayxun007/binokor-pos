import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsOptional } from 'class-validator';
import { PaginationDto } from '../../../common/index.js';
import { UserRole } from '../../../database/entities/enums.js';

/** `GET /users` so'rov parametrlari — brief 6-bo'lim + 3-bosqich topshirig'i. */
export class QueryUserDto extends PaginationDto {
  @ApiPropertyOptional({ enum: UserRole })
  @IsOptional()
  @IsEnum(UserRole, { message: 'Bunday rol mavjud emas' })
  role?: UserRole;

  @ApiPropertyOptional({ description: 'true/false' })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === 'true') return true;
    if (value === 'false') return false;
    return value;
  })
  @IsBoolean({ message: "isActive true yoki false bo'lishi kerak" })
  isActive?: boolean;
}
