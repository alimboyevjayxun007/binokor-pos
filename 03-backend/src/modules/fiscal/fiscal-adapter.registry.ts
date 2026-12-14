/**
 * ADR-14 — fiscal operator registry, keyed by `FISCAL_OPERATOR`.
 *
 * An operator-specific adapter (e.g. one per OFD operator) implements
 * `FiscalAdapter`, maps `FiscalizeOrderInput` to that operator's API and is
 * registered here under a new name; `validation.ts` accepts exactly the names
 * listed here, so an unknown name fails at startup. Every adapter registered
 * here talks to a real operator, so it sets `isReal = true` (the ADR-14
 * pre-flight then runs before it); only `NullFiscalAdapter` has `false`.
 */
import type { FiscalAdapter } from './fiscal-adapter.interface.js';
import { RealFiscalAdapter } from './real-fiscal.adapter.js';

export interface FiscalOperatorOptions {
  baseUrl: string;
  apiKey: string;
}

type FiscalAdapterFactory = (options: FiscalOperatorOptions) => FiscalAdapter;

const FISCAL_OPERATORS: ReadonlyMap<string, FiscalAdapterFactory> = new Map<
  string,
  FiscalAdapterFactory
>([
  [
    'generic',
    (options) => new RealFiscalAdapter(options.baseUrl, options.apiKey),
  ],
]);

export const DEFAULT_FISCAL_OPERATOR = 'generic';

/** Names `FISCAL_OPERATOR` may take. */
export const FISCAL_OPERATOR_NAMES: readonly string[] = [
  ...FISCAL_OPERATORS.keys(),
];

/**
 * The adapter for `operator`. Without BOTH the key and the base URL it is the
 * Null adapter (BRIEF.md rule 6: never a request without a real key). An
 * unknown operator name always throws, configured or not.
 */
export function selectFiscalAdapter(
  operator: string,
  options: FiscalOperatorOptions,
  nullAdapter: FiscalAdapter,
): FiscalAdapter {
  const factory = FISCAL_OPERATORS.get(operator);
  if (!factory) {
    throw new Error(
      `Noma'lum FISCAL_OPERATOR: "${operator}". Mumkin bo'lganlar: ${FISCAL_OPERATOR_NAMES.join(', ')}`,
    );
  }
  if (options.apiKey.length === 0 || options.baseUrl.length === 0)
    return nullAdapter;
  return factory(options);
}
