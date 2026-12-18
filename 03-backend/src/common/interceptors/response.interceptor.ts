import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RAW_RESPONSE_KEY } from '../decorators/raw-response.decorator.js';
import { Observable, map } from 'rxjs';
import type { ListMeta } from '../dto/pagination.dto.js';

interface Envelope<T> {
  data: T;
  meta?: ListMeta;
}

/**
 * Javob formatini birlashtiradi (brief 6-bo'lim):
 *   ro'yxat → { data: [...], meta: {...} }
 *   obyekt  → { data: {...} }
 *
 * Servis allaqachon `{ data, meta }` qaytargan bo'lsa, qayta o'ramaymiz —
 * aks holda `{ data: { data: [...] } }` bo'lib qolardi.
 */
@Injectable()
export class ResponseInterceptor<T> implements NestInterceptor<T, Envelope<T>> {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler<T>): Observable<Envelope<T>> {
    // `@RawResponse()` (POST /payme): a bare JSON-RPC body, no `{ data }` envelope.
    const raw = this.reflector.getAllAndOverride<boolean | undefined>(RAW_RESPONSE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (raw) return next.handle() as unknown as Observable<Envelope<T>>;

    return next.handle().pipe(
      map((payload) => {
        if (payload === undefined || payload === null) {
          return { data: payload as T };
        }
        if (typeof payload === 'object' && payload !== null && 'data' in payload) {
          return payload as unknown as Envelope<T>;
        }
        return { data: payload };
      }),
    );
  }
}
