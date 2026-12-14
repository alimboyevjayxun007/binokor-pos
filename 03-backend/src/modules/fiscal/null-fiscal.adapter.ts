import { Injectable } from '@nestjs/common';
import { FiscalStatus } from '../../database/entities/enums.js';
import type { FiscalAdapter, FiscalizeOrderInput, FiscalizeResult } from './fiscal-adapter.interface.js';

/**
 * POS-05 (ACCEPTANCE.md, E-bo'lim) — fiskal operator API kaliti/manzili
 * sozlanmaganda ishlatiladigan, "haqiqiy kalitsiz" adapter.
 *
 * BRIEF.md 6-qoida: tashqi xizmat uchun haqiqiy kalit bo'lmasa — aniq
 * holat/xato qaytariladi, SOXTA "muvaffaqiyatli" javob HECH QACHON
 * berilmaydi. Shuning uchun bu klass DOIM `SOZLANMAGAN` qaytaradi va
 * hech qanday tarmoq so'rovi yubormaydi (test/CI/dev uchun xavfsiz).
 */
@Injectable()
export class NullFiscalAdapter implements FiscalAdapter {
  readonly name = 'null' as const;
  readonly isReal = false;

  async fiscalize(_input: FiscalizeOrderInput): Promise<FiscalizeResult> {
    return {
      status: FiscalStatus.SOZLANMAGAN,
      errorMessage: "Fiskal operator ulanmagan — bu sotuv rasmiy fiskal chek bilan tasdiqlanmagan",
    };
  }
}
