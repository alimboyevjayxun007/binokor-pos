import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length, Matches } from 'class-validator';

/** `POST /subscription/cards` — the card goes straight to Payme; it is never stored or logged. */
export class CreateCardDto {
  @ApiProperty({ example: '8600069195406311', description: '16 raqamli karta raqami' })
  @IsString()
  @Matches(/^\d{16}$/, { message: "Karta raqami 16 ta raqamdan iborat bo'lishi kerak" })
  number: string;

  @ApiProperty({ example: '0399', description: 'Amal qilish muddati OOYY' })
  @IsString()
  @Matches(/^(0[1-9]|1[0-2])\d{2}$/, { message: "Muddat OOYY ko'rinishida bo'lishi kerak" })
  expire: string;
}

/** `POST /subscription/cards/verify-code`. */
export class CardTokenDto {
  @ApiProperty({ description: 'cards.create qaytargan token' })
  @IsString()
  @Length(1, 200)
  token: string;
}

/** `POST /subscription/cards/verify`. */
export class VerifyCardDto extends CardTokenDto {
  @ApiProperty({ example: '666666', description: 'SMS tasdiq kodi' })
  @IsString()
  @Matches(/^\d{4,8}$/, { message: "SMS kod 4-8 ta raqamdan iborat bo'lishi kerak" })
  code: string;
}
