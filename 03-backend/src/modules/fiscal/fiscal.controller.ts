import { Controller, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { FiscalService } from './fiscal.service.js';
import { CurrentUser, RequirePermission, type AuthUser } from '../../common/index.js';

/**
 * POS-05 (ACCEPTANCE.md, E-bo'lim) — fiskal holat/qayta urinish.
 *
 * ATAYLAB `modules/fiscal/` ichida, `OrdersController`dan ALOHIDA — D3
 * agenti ayni paytda `src/modules/orders/**`ni kengaytirmoqda (yetkazish
 * tayinlash), shuning uchun yangi endpointlar uning kontrollerini
 * band qilmaydi (`docs/ishlar/HOLAT.md` ish bo'linishi).
 *
 * By default `fiscal.status.read` and `fiscal.retry` belong to the same roles as
 * a sale (`orders.create`): OMBORCHI does not work with the cash desk.
 */
@ApiTags('Fiskal')
@ApiBearerAuth()
@Controller('fiscal')
export class FiscalController {
  constructor(private readonly fiscal: FiscalService) {}

  // E1 — statik yo'l (`/fiscal/offline-warnings`) `'orders/:id'`dan OLDIN
  // emas, lekin unga umuman O'XSHAMAYDI (boshqa segment nomi — `offline-warnings`
  // vs `orders`), shuning uchun to'qnashish YO'Q (`orders.controller.ts`dagi
  // `delivery-candidates` kabi tartib muhim bo'lgan hollardan farqli).
  @Get('offline-warnings')
  @RequirePermission('fiscal.offline_warnings.read')
  @ApiOperation({
    summary: "943-son Qaror — belgilangan muddatdan ko'p fiskallanmagan sotuvlar ro'yxati (ADMIN/MENEJER)",
  })
  offlineWarnings(@CurrentUser() user: AuthUser) {
    return this.fiscal.listOfflineWarnings(user);
  }

  @Get('orders/:id')
  @RequirePermission('fiscal.status.read')
  @ApiOperation({ summary: 'Sotuvning fiskal holati va urinishlar tarixi' })
  @ApiResponse({ status: 404, description: 'Sotuv topilmadi' })
  getStatus(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.fiscal.getStatus(id, user);
  }

  @Post('orders/:id/retry')
  @RequirePermission('fiscal.retry')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Fiskal operatorga qayta urinish' })
  @ApiResponse({ status: 404, description: 'Sotuv topilmadi' })
  retry(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.fiscal.retry(id, user);
  }
}
