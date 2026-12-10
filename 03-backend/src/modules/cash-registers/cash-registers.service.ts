import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import {
  CashRegister,
  CashShift,
  UserRole,
  Warehouse,
  type PaperWidth,
  type PrinterConnection,
} from '../../database/entities/index.js';
import {
  addStableOrder,
  paginated,
  type AuthUser,
  type ListMeta,
} from '../../common/index.js';
import { parseIpv4CidrList } from '../../common/ipv4-cidr.util.js';
import type {
  CashRegisterQueryDto,
  CreateCashRegisterDto,
  UpdateCashRegisterDto,
} from './dto/cash-register.dto.js';
import { buildTestReceipt } from './escpos.util.js';
import {
  DEFAULT_PRINTER_PORT,
  PrinterTargetError,
  resolvePrinterAddress,
} from './printer-target.util.js';
import { sendRawTcp } from './raw-tcp-printer.js';

export interface CashRegisterResponse {
  id: number;
  warehouse_id: number;
  warehouse: { id: number; name: string } | null;
  name: string;
  printer_connection: PrinterConnection;
  printer_host: string | null;
  printer_port: number | null;
  printer_name: string | null;
  paper_width: PaperWidth;
  serial_number: string | null;
  fiscal_module_number: string | null;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
}

/** The printer fields after normalisation for the chosen connection. */
export interface PrinterSettings {
  printer_connection: PrinterConnection;
  printer_host: string | null;
  printer_port: number | null;
  printer_name: string | null;
}

export const CASH_REGISTER_MESSAGES = {
  notFound: 'Kassa topilmadi',
  warehouseNotFound: 'Ombor topilmadi',
  duplicateName: 'Bu omborda shu nomli kassa allaqachon mavjud',
  networkHostRequired:
    'Tarmoq (NETWORK) printeri uchun IP manzil yoki host nomi majburiy',
  usbNameRequired: 'USB printer uchun printer nomi majburiy',
  openShiftOnDeactivate:
    'Bu kassada ochiq smena bor — nofaol qilishdan oldin smenani yoping',
  testPrintNetworkOnly:
    'Sinov cheki faqat tarmoq (NETWORK) printeri uchun yuboriladi',
  printerHostUnresolved: 'Printer manzili topilmadi',
  printerHostForbidden:
    "Printer manzili ruxsat etilgan tarmoqlar ro'yxatida emas (PRINTER_TEST_ALLOWED_CIDRS)",
  testPrintDisabled:
    "Server orqali sinov cheki bu muhitda o'chirilgan (PRINTER_TEST_ALLOWED_CIDRS)",
} as const;

const SORTABLE_COLUMNS = new Set(['id', 'name', 'created_at']);

/**
 * Keeps only the printer fields that belong to the connection: NETWORK keeps
 * host and port (port defaults to 9100), USB keeps the OS printer name, and
 * BROWSER keeps none. Throws 400 when a required field is missing.
 */
export function normalizePrinterSettings(
  input: PrinterSettings,
): PrinterSettings {
  switch (input.printer_connection) {
    case 'NETWORK':
      if (!input.printer_host)
        throw new BadRequestException(
          CASH_REGISTER_MESSAGES.networkHostRequired,
        );
      return {
        printer_connection: 'NETWORK',
        printer_host: input.printer_host,
        printer_port: input.printer_port ?? DEFAULT_PRINTER_PORT,
        printer_name: null,
      };
    case 'USB':
      if (!input.printer_name)
        throw new BadRequestException(CASH_REGISTER_MESSAGES.usbNameRequired);
      return {
        printer_connection: 'USB',
        printer_host: null,
        printer_port: null,
        printer_name: input.printer_name,
      };
    default:
      return {
        printer_connection: 'BROWSER',
        printer_host: null,
        printer_port: null,
        printer_name: null,
      };
  }
}

function toResponse(register: CashRegister): CashRegisterResponse {
  return {
    id: register.id,
    warehouse_id: register.warehouse_id,
    warehouse: register.warehouse
      ? { id: register.warehouse.id, name: register.warehouse.name }
      : null,
    name: register.name,
    printer_connection: register.printer_connection,
    printer_host: register.printer_host,
    printer_port: register.printer_port,
    printer_name: register.printer_name,
    paper_width: register.paper_width,
    serial_number: register.serial_number,
    fiscal_module_number: register.fiscal_module_number,
    is_active: register.is_active,
    created_at: register.created_at,
    updated_at: register.updated_at,
  };
}

/** Managers see deactivated registers too; everyone else only active ones. */
function seesInactive(user: AuthUser): boolean {
  return user.role === UserRole.ADMIN || user.role === UserRole.MENEJER;
}

/** ADR-13 — cash registers of the current store. */
@Injectable()
export class CashRegistersService {
  private readonly logger = new Logger(CashRegistersService.name);

  constructor(
    @InjectRepository(CashRegister)
    private readonly repo: Repository<CashRegister>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly config: ConfigService,
  ) {}

  async findAll(
    dto: CashRegisterQueryDto,
    user: AuthUser,
  ): Promise<{ data: CashRegisterResponse[]; meta: ListMeta }> {
    const qb = this.repo
      .createQueryBuilder('cr')
      .leftJoinAndSelect('cr.warehouse', 'warehouse')
      .where('cr.store_id = :storeId', { storeId: user.storeId ?? -1 });

    if (dto.warehouseId !== undefined)
      qb.andWhere('cr.warehouse_id = :warehouseId', {
        warehouseId: dto.warehouseId,
      });
    if (!(dto.includeInactive === true && seesInactive(user)))
      qb.andWhere('cr.is_active = true');
    if (dto.search)
      qb.andWhere('cr.name ILIKE :search', { search: `%${dto.search}%` });

    const sortColumn =
      dto.sortBy && SORTABLE_COLUMNS.has(dto.sortBy) ? dto.sortBy : 'name';
    const sortOrder = dto.sortBy ? (dto.sortOrder ?? 'ASC') : 'ASC';
    qb.orderBy(`cr.${sortColumn}`, sortOrder)
      .skip(dto.skip)
      .take(dto.limit ?? 20);
    addStableOrder(qb, 'cr.id', sortOrder);

    const [rows, total] = await qb.getManyAndCount();
    return paginated(rows.map(toResponse), total, dto);
  }

  async findOne(id: number, user: AuthUser): Promise<CashRegisterResponse> {
    const register = await this.findOneOrFail(id, user.storeId);
    if (!register.is_active && !seesInactive(user))
      throw new NotFoundException(CASH_REGISTER_MESSAGES.notFound);
    return toResponse(register);
  }

  /**
   * Creating a register locks its warehouse row `FOR UPDATE`, so it waits for
   * (and is seen by) a concurrent register-less `POST /cash-shifts`, which
   * holds the same row `FOR SHARE` while it checks "no active register".
   */
  async create(
    dto: CreateCashRegisterDto,
    user: AuthUser,
  ): Promise<CashRegisterResponse> {
    const storeId = user.storeId ?? -1;
    const printer = normalizePrinterSettings({
      printer_connection: dto.printer_connection ?? 'BROWSER',
      printer_host: dto.printer_host ?? null,
      printer_port: dto.printer_port ?? null,
      printer_name: dto.printer_name ?? null,
    });

    const id = await this.dataSource.transaction(async (manager) => {
      const warehouse = await manager.getRepository(Warehouse).findOne({
        where: { id: dto.warehouse_id, store_id: storeId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!warehouse)
        throw new NotFoundException(CASH_REGISTER_MESSAGES.warehouseNotFound);
      await this.assertNameFree(manager, dto.warehouse_id, dto.name);

      // `uq_cash_registers_warehouse_name` turns a concurrent duplicate into a 409
      // (`http-exception.filter.ts`); the check above gives the common case its message.
      const registers = manager.getRepository(CashRegister);
      const saved = await registers.save(
        registers.create({
          store_id: storeId,
          warehouse_id: dto.warehouse_id,
          name: dto.name,
          ...printer,
          paper_width: dto.paper_width ?? 80,
          serial_number: dto.serial_number ?? null,
          fiscal_module_number: dto.fiscal_module_number ?? null,
          is_active: dto.is_active ?? true,
        }),
      );
      return saved.id;
    });
    return toResponse(await this.findOneOrFail(id, storeId));
  }

  /**
   * The register row is locked `FOR UPDATE` before the open-shift check, so a
   * deactivation and a concurrent `POST /cash-shifts` (which holds the row
   * `FOR SHARE`) cannot both succeed.
   */
  async update(
    id: number,
    dto: UpdateCashRegisterDto,
    user: AuthUser,
  ): Promise<CashRegisterResponse> {
    await this.dataSource.transaction(async (manager) => {
      const registers = manager.getRepository(CashRegister);
      const register = await registers.findOne({
        where: { id, store_id: user.storeId ?? -1 },
        lock: { mode: 'pessimistic_write' },
      });
      if (!register)
        throw new NotFoundException(CASH_REGISTER_MESSAGES.notFound);

      if (
        dto.name !== undefined &&
        dto.name !== null &&
        dto.name !== register.name
      ) {
        await this.assertNameFree(manager, register.warehouse_id, dto.name, register.id);
        register.name = dto.name;
      }

      const connection = dto.printer_connection ?? register.printer_connection;
      const connectionChanged = connection !== register.printer_connection;
      // Switching the connection starts from the submitted fields only, so stale
      // values of the previous connection type are not carried over.
      const keep = <T>(submitted: T | undefined, stored: T | null): T | null =>
        submitted !== undefined ? submitted : connectionChanged ? null : stored;
      Object.assign(
        register,
        normalizePrinterSettings({
          printer_connection: connection,
          printer_host: keep(dto.printer_host, register.printer_host),
          printer_port: keep(dto.printer_port, register.printer_port),
          printer_name: keep(dto.printer_name, register.printer_name),
        }),
      );

      if (dto.paper_width !== undefined && dto.paper_width !== null)
        register.paper_width = dto.paper_width;
      if (dto.serial_number !== undefined)
        register.serial_number = dto.serial_number;
      if (dto.fiscal_module_number !== undefined)
        register.fiscal_module_number = dto.fiscal_module_number;
      if (dto.is_active !== undefined && dto.is_active !== null) {
        if (!dto.is_active && register.is_active)
          await this.assertNoOpenShift(manager, register.id);
        register.is_active = dto.is_active;
      }

      await registers.save(register);
    });
    return toResponse(await this.findOneOrFail(id, user.storeId));
  }

  /**
   * `POST /cash-registers/:id/test-print` — sends a fixed ESC/POS test receipt
   * to a NETWORK printer. SSRF guard: the resolved IPv4 address must fall in
   * `PRINTER_TEST_ALLOWED_CIDRS` (empty — the default in production — disables
   * the feature with a 403); any connection failure becomes a 502 that names
   * only `host:port`.
   */
  async testPrint(id: number, user: AuthUser): Promise<{ ok: true }> {
    const register = await this.findOneOrFail(id, user.storeId);
    if (
      register.printer_connection !== 'NETWORK' ||
      !register.printer_host ||
      !register.printer_port
    ) {
      throw new BadRequestException(
        CASH_REGISTER_MESSAGES.testPrintNetworkOnly,
      );
    }
    const host = register.printer_host;
    const port = register.printer_port;
    const allowed = parseIpv4CidrList(
      (this.config.get<string[]>('printerTestAllowedCidrs') ?? []).join(','),
    );
    if (allowed.length === 0) {
      throw new ForbiddenException(CASH_REGISTER_MESSAGES.testPrintDisabled);
    }

    let address: string;
    try {
      address = await resolvePrinterAddress(host, allowed);
    } catch (error) {
      if (error instanceof PrinterTargetError && error.reason === 'forbidden') {
        throw new BadRequestException(
          CASH_REGISTER_MESSAGES.printerHostForbidden,
        );
      }
      throw new BadRequestException(
        CASH_REGISTER_MESSAGES.printerHostUnresolved,
      );
    }

    const receipt = buildTestReceipt({
      registerName: register.name,
      warehouseName: register.warehouse?.name ?? '',
      paperWidth: register.paper_width,
      printedAt: new Date(),
    });
    try {
      await sendRawTcp(address, port, receipt);
    } catch (error) {
      this.logger.warn(
        `Test print to register ${register.id} failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw new BadGatewayException(
        `Printerga ulanib bo'lmadi: ${host}:${port}`,
      );
    }
    return { ok: true };
  }

  private async findOneOrFail(
    id: number,
    storeId: number | null,
  ): Promise<CashRegister> {
    const register = await this.repo.findOne({
      where: { id, store_id: storeId ?? -1 },
      relations: { warehouse: true },
    });
    if (!register) throw new NotFoundException(CASH_REGISTER_MESSAGES.notFound);
    return register;
  }

  private async assertNameFree(
    manager: EntityManager,
    warehouseId: number,
    name: string,
    exceptId?: number,
  ): Promise<void> {
    const existing = await manager.getRepository(CashRegister).findOne({
      where: { warehouse_id: warehouseId, name },
    });
    if (existing && existing.id !== exceptId)
      throw new ConflictException(CASH_REGISTER_MESSAGES.duplicateName);
  }

  private async assertNoOpenShift(
    manager: EntityManager,
    registerId: number,
  ): Promise<void> {
    const open = await manager.getRepository(CashShift).count({
      where: { cash_register_id: registerId, status: 'OCHIQ' },
    });
    if (open > 0)
      throw new ConflictException(CASH_REGISTER_MESSAGES.openShiftOnDeactivate);
  }
}
