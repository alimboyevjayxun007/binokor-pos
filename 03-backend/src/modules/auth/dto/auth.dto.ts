import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail, IsInt, IsOptional, IsString, Matches, MaxLength, MinLength, ValidateIf,
} from 'class-validator';
import { Transform } from 'class-transformer';

export class LoginDto {
  @ApiProperty({ example: 'admin@binokor.uz' })
  @IsEmail({}, { message: "Email formati noto'g'ri" })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  email: string;

  @ApiProperty({ example: 'Parol123!' })
  @IsString()
  @MinLength(6, { message: "Parol kamida 6 belgidan iborat bo'lishi kerak" })
  password: string;
}

export class RegisterDto {
  @ApiProperty({ example: 'Alimboyev Jayxun' })
  @IsString()
  @MinLength(3, { message: "F.I.Sh. kamida 3 belgidan iborat bo'lishi kerak" })
  @MaxLength(120)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  full_name: string;

  @ApiProperty({ example: 'yangi@binokor.uz' })
  @IsEmail({}, { message: "Email formati noto'g'ri" })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  email: string;

  @ApiProperty({ example: 'Parol123!', description: "Kamida 8 belgi, harf va raqam bo'lishi shart" })
  @IsString()
  @MinLength(8, { message: "Parol kamida 8 belgidan iborat bo'lishi kerak" })
  @Matches(/(?=.*[A-Za-z])(?=.*\d)/, { message: "Parolda kamida bitta harf va bitta raqam bo'lishi kerak" })
  password: string;

  @ApiPropertyOptional({ example: '+998901234567' })
  @IsOptional()
  @Matches(/^\+998\d{9}$/, { message: "Telefon raqami +998XXXXXXXXX ko'rinishida bo'lishi kerak" })
  phone?: string;
}

export class RefreshDto {
  @ApiProperty()
  @IsString()
  refresh_token: string;
}

/** SA-06 — `POST /auth/select-store`: `login()` dagi `pending_store_selection` javobidan keyin. */
export class SelectStoreDto {
  @ApiProperty({ description: "`pending_store_selection` javobidagi qisqa muddatli (2 daqiqa) token" })
  @IsString()
  preauth_token: string;

  @ApiProperty({ example: 1 })
  @IsInt({ message: "Do'kon ID si butun son bo'lishi kerak" })
  store_id: number;
}

export class ChangePasswordDto {
  @ApiProperty()
  @IsString()
  current_password: string;

  @ApiProperty()
  @IsString()
  @MinLength(8, { message: "Yangi parol kamida 8 belgidan iborat bo'lishi kerak" })
  @Matches(/(?=.*[A-Za-z])(?=.*\d)/, { message: "Parolda kamida bitta harf va bitta raqam bo'lishi kerak" })
  new_password: string;
}

export class UpdateProfileDto {
  @ApiPropertyOptional({ example: 'Alimboyev Jayxun' })
  @IsOptional()
  @IsString({ message: "F.I.Sh. matn bo'lishi kerak" })
  @MinLength(3, { message: "F.I.Sh. kamida 3 belgidan iborat bo'lishi kerak" })
  @MaxLength(120, { message: "F.I.Sh. 120 belgidan oshmasligi kerak" })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  full_name?: string;

  @ApiPropertyOptional({ example: '+998901234567' })
  @IsOptional()
  @ValidateIf((dto: UpdateProfileDto) => Boolean(dto.phone))
  @Matches(/^\+998\d{9}$/, { message: "Telefon raqami +998XXXXXXXXX ko'rinishida bo'lishi kerak" })
  phone?: string;
}
