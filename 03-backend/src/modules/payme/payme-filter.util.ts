import { HttpException, HttpStatus } from '@nestjs/common';
import { PAYME_ERROR, PaymeError, paymeErrorBody, type JsonRpcErrorBody } from './payme.errors.js';

/** `POST /payme` (and a wrong method on the same path), with or without the global prefix. */
export function isPaymeRequest(request: { originalUrl?: string; url?: string }): boolean {
  const path = (request.originalUrl ?? request.url ?? '').split('?')[0] ?? '';
  return /^\/(?:api\/v1\/)?payme\/?$/.test(path);
}

/**
 * JSON-RPC body for an exception thrown before/outside `PaymeService`
 * (body-parser failure, wrong HTTP method, unexpected error). HTTP status 200.
 */
export function paymeFilterBody(exception: unknown): JsonRpcErrorBody {
  const err = exception as { type?: string; status?: number; statusCode?: number } | undefined;
  if (err?.type === 'entity.parse.failed' || exception instanceof SyntaxError) {
    return paymeErrorBody(null, new PaymeError(PAYME_ERROR.PARSE_ERROR));
  }
  if (err?.type === 'entity.too.large') {
    return paymeErrorBody(null, new PaymeError(PAYME_ERROR.INVALID_REQUEST));
  }
  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    if (status === HttpStatus.NOT_FOUND || status === HttpStatus.METHOD_NOT_ALLOWED) {
      return paymeErrorBody(null, new PaymeError(PAYME_ERROR.METHOD_NOT_ALLOWED));
    }
    // The handler has no DTO validation, so a 400 here can only come from the body parser
    // (Nest turns its SyntaxError into BadRequestException): invalid JSON.
    if (status === HttpStatus.BAD_REQUEST) {
      return paymeErrorBody(null, new PaymeError(PAYME_ERROR.PARSE_ERROR));
    }
    if (status === HttpStatus.PAYLOAD_TOO_LARGE) {
      return paymeErrorBody(null, new PaymeError(PAYME_ERROR.INVALID_REQUEST));
    }
  }
  return paymeErrorBody(null, new PaymeError(PAYME_ERROR.SYSTEM));
}
