import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Unit } from '../../database/entities/index.js';
import { paginated, type PaginationDto } from '../../common/index.js';

/**
 * Brief 4.3 / 6-bo'lim A — o'lchov birliklari ro'yxati.
 *
 * Juda kam sonli statik ma'lumot (bir nechta qator), shuning uchun haqiqiy
 * sahifalash (skip/take) qo'llanmaydi — hammasi bir martada qaytadi. Ammo
 * javob shakli boshqa ro'yxat endpointlari bilan bir xil bo'lishi uchun
 * natija `paginated()` orqali `{ data, meta }` ko'rinishiga o'raladi.
 */
@Injectable()
export class UnitsService {
  constructor(@InjectRepository(Unit) private readonly unitRepo: Repository<Unit>) {}

  async findAll(dto: PaginationDto) {
    const rows = await this.unitRepo.find({ order: { id: 'ASC' } });
    return paginated(rows, rows.length, dto);
  }
}
