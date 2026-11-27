import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { RequirePermission, Roles } from '../../common/index.js';
import { UserRole } from '../../database/entities/enums.js';
import { SuperadminStoresService } from './superadmin-stores.service.js';
import { CreateStoreDto } from './dto/create-store.dto.js';
import { QueryStoreDto } from './dto/query-store.dto.js';
import { UpdateStoreStatusDto } from './dto/update-store-status.dto.js';

/**
 * SA-01/SA-02 (ACCEPTANCE-2.md) — do'kon provisioning/ko'rish, FAQAT
 * SUPERADMIN. `@Roles(SUPERADMIN)` + `@RequirePermission('platform.stores.manage')`
 * — PRM-03/06 bilan BIR XIL "ikkisi ham qondirilishi SHART" naqshi
 * (`superadmin-permissions.controller.ts`ga qarang).
 */
@ApiTags("Superadmin — do'konlar")
@ApiBearerAuth()
@Roles(UserRole.SUPERADMIN)
@RequirePermission('platform.stores.manage')
@Controller('superadmin/stores')
export class SuperadminStoresController {
  constructor(private readonly service: SuperadminStoresService) {}

  @Post()
  @ApiOperation({ summary: "Yangi, BO'SH do'kon yaratish" })
  @ApiResponse({ status: 400, description: "Nomi bo'sh" })
  create(@Body() dto: CreateStoreDto) {
    return this.service.create(dto);
  }

  @Get()
  @ApiOperation({ summary: "Do'konlar ro'yxati (sahifalash/qidiruv/filtr) — xodim/ombor/sotuv agregatlari bilan" })
  findAll(@Query() dto: QueryStoreDto) {
    return this.service.findAll(dto);
  }

  @Get(':id')
  @ApiOperation({ summary: "Bitta do'konning to'liq tafsiloti + xodimlar ro'yxati" })
  @ApiResponse({ status: 404, description: "Do'kon topilmadi" })
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(id);
  }

  /**
   * SA-08/AUD-03 — bloklash/faollashtirish (`SA-PANEL-SPEC.md` 186-204,
   * "Bloklash"/"Faollashtirish" tugmalari). Audit yozuvi (`STORE_DEACTIVATED`/
   * `STORE_REACTIVATED`) `AuditInterceptor` orqali AVTOMATIK — qo'lda
   * qo'shimcha chaqiruv SHART EMAS (`audit.interceptor.ts`dagi
   * `resolveSuperadminAction()` javob tanasidagi `is_active`ga qarab
   * ikkisini ajratadi).
   */
  @Patch(':id')
  @ApiOperation({ summary: "Do'konni bloklash (is_active:false) yoki faollashtirish (is_active:true)" })
  @ApiResponse({ status: 404, description: "Do'kon topilmadi" })
  updateStatus(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateStoreStatusDto) {
    return this.service.updateStatus(id, dto.is_active);
  }
}
