import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt } from 'class-validator';

/**
 * PRM-02 — `DELETE /superadmin/users/:id/permissions/:code?store_id=N`.
 * `UNIQUE(user_id, store_id, permission_code)` uch ustunli — qaysi
 * do'kon uchun override o'chirilishi ANIQ ko'rsatilishi SHART (PATCH bilan
 * BIR XIL shartnoma, C.3 chekka holati — qator butunlay o'chadi, rol
 * standart holatiga qaytadi).
 */
export class DeleteUserPermissionQueryDto {
  @ApiProperty({ example: 1 })
  @Transform(({ value }) => (value === undefined || value === '' ? undefined : Number(value)))
  @IsInt({ message: "store_id butun son bo'lishi kerak" })
  store_id: number;
}
