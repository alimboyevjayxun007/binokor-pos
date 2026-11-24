import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  Permission, RolePermission, User, UserPermission, UserStore,
} from '../../database/entities/index.js';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { SuperadminPermissionsService } from './superadmin-permissions.service.js';
import { SuperadminPermissionsController } from './superadmin-permissions.controller.js';
import { SuperadminUserPermissionsController } from './superadmin-user-permissions.controller.js';

/**
 * PRM-01/02/04/06/07 (ACCEPTANCE-2.md) — SUPERADMIN ruxsat boshqaruvi.
 * SA (do'kon/foydalanuvchi provisioning paneli) VA AUD-02..05 (platforma
 * audit) ATAYLAB bu modulga KIRMAYDI — vazifa doirasidan tashqarida,
 * kelajakda alohida modul/kengaytirish sifatida qo'shiladi.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([Permission, RolePermission, UserPermission, User, UserStore]),
    AuditLogsModule,
  ],
  controllers: [SuperadminPermissionsController, SuperadminUserPermissionsController],
  providers: [SuperadminPermissionsService],
  exports: [SuperadminPermissionsService],
})
export class SuperadminModule {}
