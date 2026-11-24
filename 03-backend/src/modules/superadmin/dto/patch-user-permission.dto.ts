import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsString, MaxLength, MinLength } from 'class-validator';

/**
 * PRM-02 — `PATCH /superadmin/users/:id/permissions`. `store_id` MAJBURIY
 * (PRM-07 — foydalanuvchi shu do'konga biriktirilganini tasdiqlash uchun
 * aniq qiymat kerak; Bosqich-1'da har bir foydalanuvchi aynan bitta
 * do'konga biriktirilgan, lekin API shartnomasi kelajakdagi ko'p-do'konli
 * biriktirishga (A.6/SA-06) tayyor — qaysi do'kon uchun ekanini ANIQ
 * ko'rsatish talab qilinadi, "joriy do'kon" taxmin qilinmaydi).
 */
export class PatchUserPermissionDto {
  @ApiProperty({ example: 'reports.sales', minLength: 1, maxLength: 60 })
  @IsString({ message: "Ruxsat kodi matn bo'lishi kerak" })
  @MinLength(1)
  @MaxLength(60, { message: "Ruxsat kodi 60 belgidan oshmasligi kerak" })
  permission_code: string;

  @ApiProperty({ example: true, description: 'true — GRANT, false — aniq DENY (rol bersa ham ustun)' })
  @IsBoolean({ message: "granted true yoki false bo'lishi kerak" })
  granted: boolean;

  @ApiProperty({ example: 1, description: "Foydalanuvchi biriktirilgan do'kon ID'si" })
  @IsInt({ message: "store_id butun son bo'lishi kerak" })
  store_id: number;
}
