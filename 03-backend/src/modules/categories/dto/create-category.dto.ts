import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateCategoryDto {
  @ApiProperty({ example: 'Qurilish aralashmalari', minLength: 2, maxLength: 100 })
  @IsString({ message: "Kategoriya nomi matn bo'lishi kerak" })
  @MinLength(2, { message: "Kategoriya nomi kamida 2 belgidan iborat bo'lishi kerak" })
  @MaxLength(100, { message: "Kategoriya nomi 100 belgidan oshmasligi kerak" })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  name: string;

  @ApiPropertyOptional({ example: 1, description: 'Ota kategoriya ID si' })
  @IsOptional()
  @IsInt({ message: "Ota kategoriya ID si butun son bo'lishi kerak" })
  parent_id?: number;

  @ApiPropertyOptional({ example: 'Sement, gips va boshqa qurilish aralashmalari' })
  @IsOptional()
  @IsString({ message: "Izoh matn bo'lishi kerak" })
  description?: string;
}
