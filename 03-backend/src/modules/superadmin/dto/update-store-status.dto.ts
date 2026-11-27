import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';

/**
 * SA-08/AUD-03 (ACCEPTANCE-2.md, `docs/ishlar/SA-PANEL-SPEC.md` 186-204) —
 * `PATCH /superadmin/stores/:id`: do'konni bloklash/faollashtirish.
 *
 * ATAYLAB FAQAT `is_active` — `name`/`legal_name`/boshqa maydonlarni
 * tahrirlash UMUMAN so'ralmagan (brief/SA-PANEL-SPEC bo'yicha SUPERADMIN
 * panelida FAQAT shu amal bor). Kelajakda to'liq tahrirlash kerak bo'lsa —
 * ALOHIDA DTO/band, bu yerga QO'SHILMAYDI (bitta DTO — bitta aniq maqsad).
 */
export class UpdateStoreStatusDto {
  @ApiProperty({ description: "true — faollashtirish, false — bloklash" })
  @IsBoolean({ message: "is_active true/false bo'lishi kerak" })
  is_active: boolean;
}
