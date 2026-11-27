import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsOptional } from 'class-validator';
import { PaginationDto } from '../../../common/index.js';
import { UserRole } from '../../../database/entities/enums.js';

/**
 * SA-backend agentining ochiq bandi — `GET /superadmin/users`: mavjud
 * `?page&limit&search&sortBy&sortOrder` konvensiyasi (`query-store.dto.ts`/
 * `modules/users/dto/query-user.dto.ts` naqshi) + platforma darajasiga
 * xos ikki filtr: `role` (SUPERADMIN HAM mumkin — `users/dto/query-user.
 * dto.ts`dagidan farqli, bu yerda cheklov yo'q) va `unassigned`
 * (`SuperadminUsersPage.tsx`dagi "Biriktirilmagan" filtri — hech qanday
 * `user_stores` qatori yo'q foydalanuvchilar).
 */
export class QueryPlatformUserDto extends PaginationDto {
  @ApiPropertyOptional({ enum: UserRole })
  @IsOptional()
  @IsEnum(UserRole, { message: 'Bunday rol mavjud emas' })
  role?: UserRole;

  @ApiPropertyOptional({ description: 'true/false' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean({ message: "isActive true/false bo'lishi kerak" })
  isActive?: boolean;

  @ApiPropertyOptional({ description: "Hech qanday do'konga biriktirilmagan foydalanuvchilar (SuperadminUsersPage filtri)" })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean({ message: "unassigned true/false bo'lishi kerak" })
  unassigned?: boolean;
}
