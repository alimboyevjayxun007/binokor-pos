import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

interface AttemptRecord {
  count: number;
  lockedUntil: number | null;
}

/**
 * SYS-01 — login uchun "brute-force" himoyasi.
 *
 * `@nestjs/throttler` (IP bo'yicha) umumiy so'rov tezligini cheklaydi, lekin
 * buzg'unchi ko'p IP dan (botnet, proksi) bitta hisobga parol sinab ko'rishi
 * mumkin. Shu sababli QO'SHIMCHA ravishda — email bo'yicha — ketma-ket
 * muvaffaqiyatsiz urinishlar sanaladi: chegaradan (`LOGIN_LOCKOUT_THRESHOLD`,
 * standart 5) oshsa, hisob bir necha daqiqaga (`LOGIN_LOCKOUT_MINUTES`,
 * standart 15) vaqtincha bloklanadi.
 *
 * Holat jarayon xotirasida (`Map`) saqlanadi — bu ephemeral xavfsizlik
 * hisoblagichi, biznes ma'lumot emas, shuning uchun server qayta
 * ishga tushganda tozalanishi muammo emas (brief 6-band: "real rejim" talabi
 * biznes ma'lumotlarga tegishli, bu yerda soxta/statik DATA emas).
 */
@Injectable()
export class LoginAttemptsService {
  private readonly attempts = new Map<string, AttemptRecord>();

  constructor(private readonly config: ConfigService) {}

  private threshold(): number {
    return this.config.get<number>('auth.loginLockoutThreshold') ?? 5;
  }

  private lockoutMs(): number {
    return (this.config.get<number>('auth.loginLockoutMinutes') ?? 15) * 60_000;
  }

  private key(email: string): string {
    return email.trim().toLowerCase();
  }

  /** Hisob hozir bloklangan bo'lsa — 429 (o'zbekcha xabar bilan) tashlaydi. */
  assertNotLocked(email: string): void {
    const record = this.attempts.get(this.key(email));
    if (!record?.lockedUntil) return;

    const remainingMs = record.lockedUntil - Date.now();
    if (remainingMs <= 0) {
      this.attempts.delete(this.key(email));
      return;
    }

    const minutesLeft = Math.ceil(remainingMs / 60_000);
    throw new HttpException(
      `Juda ko'p muvaffaqiyatsiz urinish. Hisobingiz vaqtincha bloklandi — ${minutesLeft} daqiqadan keyin qaytadan urinib ko'ring.`,
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }

  /** Muvaffaqiyatsiz urinishni hisoblaydi, chegaraga yetganda bloklaydi. */
  recordFailure(email: string): void {
    const key = this.key(email);
    const record = this.attempts.get(key) ?? { count: 0, lockedUntil: null };
    record.count += 1;
    if (record.count >= this.threshold()) {
      record.lockedUntil = Date.now() + this.lockoutMs();
    }
    this.attempts.set(key, record);
  }

  /** Muvaffaqiyatli kirishda hisoblagich tozalanadi. */
  recordSuccess(email: string): void {
    this.attempts.delete(this.key(email));
  }
}
