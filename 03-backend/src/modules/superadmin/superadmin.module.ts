import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  CashShift, Order, Payment, Permission, RolePermission, StockMovement, Store, Supply,
  SupplierPayment, User, UserPermission, UserStore, Warehouse, WarehouseTransfer,
} from '../../database/entities/index.js';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { SuperadminPermissionsService } from './superadmin-permissions.service.js';
import { SuperadminPermissionsController } from './superadmin-permissions.controller.js';
import { SuperadminUserPermissionsController } from './superadmin-user-permissions.controller.js';
import { SuperadminStoresService } from './superadmin-stores.service.js';
import { SuperadminStoresController } from './superadmin-stores.controller.js';
import { SuperadminUsersService } from './superadmin-users.service.js';
import { SuperadminUsersController } from './superadmin-users.controller.js';

/**
 * PRM-01/02/04/06/07 + SA-01..05/07 (ACCEPTANCE-2.md) — SUPERADMIN ruxsat
 * boshqaruvi VA do'kon/foydalanuvchi provisioning paneli (BACKEND qismi).
 * AUD-02..05 (platforma audit) VA SA-08 (frontend) ATAYLAB bu modulga
 * KIRMAYDI — keyingi agentning vazifasi.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Permission, RolePermission, UserPermission, User, UserStore, Store, Warehouse, Order,
      // DELETE /superadmin/users/:id — FK RESTRICT tekshiruvi uchun (500
      // o'rniga 409, `UsersService.remove()` BILAN BIR XIL xavf sinfi,
      // lekin platforma darajasida KO'PROQ jadval: `modules/users`dagi
      // ADMIN faqat o'z do'koni xodimini o'chiradi, bu yerda SUPERADMIN
      // har qanday xodimni — shu jumladan kassa/ta'minot/ko'chirish
      // hujjatlari yaratgan ADMIN/MENEJER/OMBORCHIni ham — o'chirishga
      // urinishi mumkin).
      StockMovement, Payment, CashShift, Supply, SupplierPayment, WarehouseTransfer,
    ]),
    AuditLogsModule,
  ],
  controllers: [
    SuperadminPermissionsController, SuperadminUserPermissionsController,
    SuperadminStoresController, SuperadminUsersController,
  ],
  providers: [SuperadminPermissionsService, SuperadminStoresService, SuperadminUsersService],
  exports: [SuperadminPermissionsService],
})
export class SuperadminModule {}
