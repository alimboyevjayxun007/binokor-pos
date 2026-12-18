import {
  ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { QueryFailedError } from 'typeorm';
import { isPaymeRequest, paymeFilterBody } from '../../modules/payme/payme-filter.util.js';
import { PAYME_ERROR, PaymeError, paymeErrorBody } from '../../modules/payme/payme.errors.js';

/** PostgreSQL xato kodlari — https://www.postgresql.org/docs/current/errcodes-appendix.html */
const PG_UNIQUE_VIOLATION = '23505';
const PG_FOREIGN_KEY_VIOLATION = '23503';
const PG_CHECK_VIOLATION = '23514';

interface PgError {
  code?: string;
  detail?: string;
  constraint?: string;
}

/**
 * Barcha xatolarni brief 6-bo'limidagi yagona shaklga keltiradi:
 * `{ statusCode, message, error, path, timestamp }`
 *
 * Ma'lumotlar bazasi xatolari ham shu yerda foydalanuvchi o'qiydigan
 * o'zbekcha matnga aylantiriladi — frontend `message` ni to'g'ridan-to'g'ri
 * toast'da ko'rsatadi.
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    // ADR-16 — `POST /payme` speaks JSON-RPC: body-parser errors (-32700), a wrong
    // HTTP method (-32300) and anything else (-32400) are answered with HTTP 200 and
    // a JSON-RPC error, never with the REST error shape.
    if (isPaymeRequest(request)) {
      const throttled = exception instanceof HttpException && exception.getStatus() === HttpStatus.TOO_MANY_REQUESTS;
      if (!(exception instanceof HttpException)) {
        this.logger.error(
          `Payme so'rovida kutilmagan xato: ${exception instanceof Error ? exception.message : String(exception)}`,
          exception instanceof Error ? exception.stack : undefined,
        );
      }
      // Failed-auth throttle (M4) keeps HTTP 429; everything else is HTTP 200 (JSON-RPC).
      response.status(throttled ? HttpStatus.TOO_MANY_REQUESTS : HttpStatus.OK)
        .json(throttled ? paymeErrorBody(null, new PaymeError(PAYME_ERROR.AUTH)) : paymeFilterBody(exception));
      return;
    }

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = 'Serverda kutilmagan xatolik yuz berdi';
    let error = 'Internal Server Error';
    // ADR-15/16 — optional machine-readable code (`SUBSCRIPTION_REQUIRED`, `TARIFF_LIMIT_REACHED`).
    let code: string | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
      } else if (typeof body === 'object' && body !== null) {
        const parsed = body as { message?: string | string[]; error?: string; code?: string };
        message = parsed.message ?? exception.message;
        error = parsed.error ?? error;
        if (typeof parsed.code === 'string') code = parsed.code;
      }
      if (error === 'Internal Server Error') error = exception.name.replace('Exception', '');
      // SYS-01 — `@nestjs/throttler` statusni to'g'ri (429) qo'yadi, lekin
      // `error` nomini "Throttler" deb yozadi — bu yerda semantik to'g'ri
      // standart HTTP nomiga almashtiramiz.
      if (status === HttpStatus.TOO_MANY_REQUESTS) error = 'Too Many Requests';
    } else if (exception instanceof QueryFailedError) {
      const pg = exception.driverError as PgError;
      switch (pg.code) {
        case PG_UNIQUE_VIOLATION:
          status = HttpStatus.CONFLICT;
          error = 'Conflict';
          message = uniqueMessage(pg.constraint);
          break;
        case PG_FOREIGN_KEY_VIOLATION:
          status = HttpStatus.CONFLICT;
          error = 'Conflict';
          message = "Bu yozuv boshqa ma'lumotlar bilan bog'langan — avval ularni o'zgartiring";
          break;
        case PG_CHECK_VIOLATION:
          status = HttpStatus.BAD_REQUEST;
          error = 'Bad Request';
          message = "Kiritilgan qiymat ruxsat etilgan chegaradan tashqarida";
          break;
        default:
          this.logger.error(`Baza xatosi: ${exception.message}`, exception.stack);
      }
    } else {
      this.logger.error(
        `Kutilmagan xato: ${exception instanceof Error ? exception.message : String(exception)}`,
        exception instanceof Error ? exception.stack : undefined,
      );
    }

    response.status(status).json({
      statusCode: status,
      message,
      error,
      ...(code ? { code } : {}),
      path: request.url,
      timestamp: new Date().toISOString(),
    });
  }
}

/** Unikal cheklov nomidan tushunarli xabar yasaydi. */
function uniqueMessage(constraint?: string): string {
  if (!constraint) return 'Bunday yozuv allaqachon mavjud';
  if (constraint.includes('email')) return 'Bu email allaqachon band';
  if (constraint.includes('sku')) return 'Bu SKU allaqachon mavjud';
  if (constraint.includes('slug')) return 'Bunday nomli kategoriya allaqachon bor';
  if (constraint.includes('order_number')) return 'Bu sotuv raqami allaqachon mavjud';
  if (constraint.includes('stock_product_warehouse')) return 'Bu mahsulot uchun shu omborda qoldiq yozuvi allaqachon bor';
  // POS-01 — shtrix-kod boshqa mahsulotda allaqachon ishlatilgan.
  if (constraint.includes('barcode')) return 'Bu shtrix-kod boshqa mahsulotda allaqachon mavjud';
  // ADR-13 — one open shift per register and per user (checked before the per-warehouse rule,
  // all three index names share the `cash_shifts_one_open` prefix).
  if (constraint.includes('cash_shifts_one_open_per_register')) return 'Bu kassada allaqachon ochiq smena mavjud';
  if (constraint.includes('cash_shifts_one_open_per_user')) {
    return 'Sizda allaqachon ochiq kassa smenasi bor — yangisini ochishdan oldin uni yoping';
  }
  // POS-03 — bir ombor uchun bir vaqtda faqat bitta OCHIQ kassa smenasi bo'lishi mumkin.
  if (constraint.includes('cash_shifts_one_open')) return 'Bu ombor uchun allaqachon ochiq kassa smenasi mavjud';
  if (constraint.includes('cash_registers_warehouse_name')) return 'Bu omborda shu nomli kassa allaqachon mavjud';
  return 'Bunday yozuv allaqachon mavjud';
}
