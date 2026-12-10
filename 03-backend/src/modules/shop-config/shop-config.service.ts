import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CashRegister, Store, UserRole, type PaperWidth } from '../../database/entities/index.js';
import type { AuthUser } from '../../common/index.js';
import type { AppConfig } from '../../config/configuration.js';
import type { UpdateStoreRequisitesDto } from './dto/store-requisites.dto.js';

/**
 * DE-FIX band 1 (POS-02) — chekda qonun talab qiladigan do'kon rekvizitlari.
 * ADR-13 — rekvizitlar joriy do'kon qatoridan, kassa ma'lumotlari tanlangan
 * kassadan olinadi.
 */
export interface ReceiptConfigResponse {
  legal_name: string;
  inn: string | null;
  address: string | null;
  phone: string | null;
  /** 943-son Qaror rekviziti. `null` — hali sozlanmagan (soxta raqam chiqarilmaydi). */
  fiscal_module_number: string | null;
  /**
   * ADR-13 — the fields below are `null` without `?cashRegisterId=`. Printer
   * settings are not here on purpose (this route has no permission guard); they
   * are read through `GET /cash-registers`.
   */
  serial_number: string | null;
  paper_width: PaperWidth | null;
  cash_register_name: string | null;
}

export interface StoreRequisitesResponse {
  id: number;
  name: string;
  legal_name: string | null;
  inn: string | null;
  address: string | null;
  phone: string | null;
}

const STORE_NOT_FOUND = "Do'kon topilmadi";
const REGISTER_NOT_FOUND = 'Kassa topilmadi';

function toRequisites(store: Store): StoreRequisitesResponse {
  return {
    id: store.id,
    name: store.name,
    legal_name: store.legal_name,
    inn: store.inn,
    address: store.address,
    phone: store.phone,
  };
}

@Injectable()
export class ShopConfigService {
  constructor(
    private readonly config: ConfigService<AppConfig, true>,
    @InjectRepository(Store) private readonly stores: Repository<Store>,
    @InjectRepository(CashRegister) private readonly registers: Repository<CashRegister>,
  ) {}

  /**
   * `GET /config/receipt`.
   *
   * Requisites come from the current store row. The `.env` shop config
   * (`SHOP_*`, `FISCAL_MODULE_NUMBER`) is a fallback only while the platform
   * has exactly one store: with several stores it belongs to none of them, so
   * each store gets its own values (`null` when empty; `legal_name` falls back
   * to the store name). SUPERADMIN has no store.
   *
   * With `cashRegisterId` the register's fiscal module number, serial number,
   * paper width and name are returned; a register outside the store, or a
   * deactivated one for anyone but ADMIN/MENEJER, is a 404.
   */
  async receipt(user: AuthUser, cashRegisterId?: number): Promise<ReceiptConfigResponse> {
    const store = user.storeId === null ? null : await this.stores.findOne({ where: { id: user.storeId } });

    let register: CashRegister | null = null;
    if (cashRegisterId !== undefined) {
      register = user.storeId === null
        ? null
        : await this.registers.findOne({ where: { id: cashRegisterId, store_id: user.storeId } });
      const seesInactive = user.role === UserRole.ADMIN || user.role === UserRole.MENEJER;
      if (!register || (!register.is_active && !seesInactive)) throw new NotFoundException(REGISTER_NOT_FOUND);
    }

    const singleStore = (await this.stores.count()) === 1;
    const env = this.config.get('shop', { infer: true });
    const fallback = (value: string): string | null => (singleStore && value ? value : null);

    return {
      legal_name: store?.legal_name || fallback(env.legalName) || store?.name || 'BINOKOR',
      inn: store?.inn || fallback(env.inn),
      address: store?.address || fallback(env.address),
      phone: store?.phone || fallback(env.phone),
      fiscal_module_number: register ? register.fiscal_module_number : fallback(env.fiscalModuleNumber),
      serial_number: register?.serial_number ?? null,
      paper_width: register?.paper_width ?? null,
      cash_register_name: register?.name ?? null,
    };
  }

  /** `GET /store/requisites` — the stored values, without the `.env` fallback. */
  async getRequisites(user: AuthUser): Promise<StoreRequisitesResponse> {
    return toRequisites(await this.findStore(user));
  }

  /** `PATCH /store/requisites` — only the current tenant store. */
  async updateRequisites(dto: UpdateStoreRequisitesDto, user: AuthUser): Promise<StoreRequisitesResponse> {
    const store = await this.findStore(user);
    if (dto.legal_name !== undefined) store.legal_name = dto.legal_name;
    if (dto.inn !== undefined) store.inn = dto.inn;
    if (dto.address !== undefined) store.address = dto.address;
    if (dto.phone !== undefined) store.phone = dto.phone;
    return toRequisites(await this.stores.save(store));
  }

  private async findStore(user: AuthUser): Promise<Store> {
    const store = user.storeId === null ? null : await this.stores.findOne({ where: { id: user.storeId } });
    if (!store) throw new NotFoundException(STORE_NOT_FOUND);
    return store;
  }
}
