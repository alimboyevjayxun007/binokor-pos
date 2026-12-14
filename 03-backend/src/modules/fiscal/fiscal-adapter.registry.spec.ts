/** ADR-14 — operator adapter selection by `FISCAL_OPERATOR`. */
import { describe, expect, it } from 'vitest';
import { NullFiscalAdapter } from './null-fiscal.adapter.js';
import { RealFiscalAdapter } from './real-fiscal.adapter.js';
import { DEFAULT_FISCAL_OPERATOR, FISCAL_OPERATOR_NAMES, selectFiscalAdapter } from './fiscal-adapter.registry.js';

const CONFIGURED = { baseUrl: 'https://fiscal.example.test', apiKey: 'test-key' };

describe('selectFiscalAdapter', () => {
  it("lists 'generic' as the default operator", () => {
    expect(DEFAULT_FISCAL_OPERATOR).toBe('generic');
    expect(FISCAL_OPERATOR_NAMES).toContain('generic');
  });

  it("'generic' with key and URL is the RealFiscalAdapter", () => {
    const adapter = selectFiscalAdapter('generic', CONFIGURED, new NullFiscalAdapter());
    expect(adapter).toBeInstanceOf(RealFiscalAdapter);
    expect(adapter.name).toBe('real');
  });

  it.each([
    { baseUrl: '', apiKey: 'k' },
    { baseUrl: 'https://x.test', apiKey: '' },
    { baseUrl: '', apiKey: '' },
  ])('without both key and URL it is the Null adapter (%j)', (options) => {
    const nullAdapter = new NullFiscalAdapter();
    expect(selectFiscalAdapter('generic', options, nullAdapter)).toBe(nullAdapter);
  });

  it('an unknown operator throws, configured or not', () => {
    expect(() => selectFiscalAdapter('unknown-ofd', CONFIGURED, new NullFiscalAdapter())).toThrow(/FISCAL_OPERATOR/);
    expect(() => selectFiscalAdapter('unknown-ofd', { baseUrl: '', apiKey: '' }, new NullFiscalAdapter())).toThrow(/FISCAL_OPERATOR/);
    expect(() => selectFiscalAdapter('constructor', CONFIGURED, new NullFiscalAdapter())).toThrow(/FISCAL_OPERATOR/);
  });
});
