import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Endpointni autentifikatsiyasiz ochiq qiladi.
 *
 * JWT guard butun ilovaga global qo'llanadi, shuning uchun kirish va
 * ro'yxatdan o'tish kabi endpointlar aynan shu dekorator bilan belgilanadi —
 * "unutib qo'yish" xavfi kamayadi (xavfsiz standart).
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
