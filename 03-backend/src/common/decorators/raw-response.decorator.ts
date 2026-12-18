import { SetMetadata } from '@nestjs/common';

export const RAW_RESPONSE_KEY = 'rawResponse';

/**
 * Skips the `{ data }` envelope of `ResponseInterceptor`. Used by `POST /payme`
 * only: the Payme Merchant API demands a bare JSON-RPC 2.0 body.
 */
export const RawResponse = () => SetMetadata(RAW_RESPONSE_KEY, true);
