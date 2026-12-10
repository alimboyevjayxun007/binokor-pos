import { describe, expect, it } from 'vitest';
import { isValidPrinterHost, isValidPrinterPort, printerConnectionText } from './printer';

describe('isValidPrinterHost', () => {
  it.each(['192.168.1.200', '10.0.0.5', '127.0.0.1', 'printer-1', 'pos.local'])('accepts %s', (host) => {
    expect(isValidPrinterHost(host)).toBe(true);
  });

  it.each(['', '  ', '999.1.1.1', '192.168.1', '192.168.1.200:9100', 'http://printer', '-bad.host', 'a b'])(
    'rejects %j',
    (host) => {
      expect(isValidPrinterHost(host)).toBe(false);
    },
  );
});

describe('isValidPrinterPort', () => {
  it.each([9100, 9105, 9109])('accepts %d', (port) => expect(isValidPrinterPort(port)).toBe(true));
  it.each([0, 1, 80, 9099, 9110, 65535, 9100.5, Number.NaN])('rejects %d', (port) => expect(isValidPrinterPort(port)).toBe(false));
});

describe('printerConnectionText', () => {
  const none = { printer_host: null, printer_port: null, printer_name: null };

  it('shows host and port for a network printer', () => {
    expect(printerConnectionText({ ...none, printer_connection: 'NETWORK', printer_host: '192.168.1.200', printer_port: 9100 }))
      .toBe('Tarmoq · 192.168.1.200:9100');
  });

  it('shows the OS printer name for USB', () => {
    expect(printerConnectionText({ ...none, printer_connection: 'USB', printer_name: 'XP_Q260' })).toBe('USB · XP_Q260');
  });

  it('shows only the kind for the browser', () => {
    expect(printerConnectionText({ ...none, printer_connection: 'BROWSER' })).toBe('Brauzer');
  });
});
