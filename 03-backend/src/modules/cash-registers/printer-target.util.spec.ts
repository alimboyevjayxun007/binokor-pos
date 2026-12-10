import { describe, expect, it } from 'vitest';
import {
  PrinterTargetError, isAllowedPrinterAddress, isValidPrinterHost, resolvePrinterAddress,
} from './printer-target.util.js';
import { parseIpv4CidrList } from '../../common/ipv4-cidr.util.js';

describe('printer-target.util', () => {
  it.each(['192.168.1.50', '10.0.0.1', 'printer', 'xp-q260.local', 'a.b-c.example'])('accepts host %s', (host) => {
    expect(isValidPrinterHost(host)).toBe(true);
  });

  it.each(['', '999.1.1.1', '192.168.1', '-bad.host', 'bad_host', 'http://192.168.1.5', '192.168.1.5:9100', 'a'.repeat(256)])(
    'rejects host %j',
    (host) => {
      expect(isValidPrinterHost(host)).toBe(false);
    },
  );

  const DEV = parseIpv4CidrList('127.0.0.0/8,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16');

  it.each(['10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.0.10', '127.0.0.1'])('allows %s inside the allowlist', (ip) => {
    expect(isAllowedPrinterAddress(ip, DEV)).toBe(true);
  });

  it.each(['8.8.8.8', '172.15.0.1', '172.32.0.1', '100.64.0.1'])('refuses %s outside the allowlist', (ip) => {
    expect(isAllowedPrinterAddress(ip, DEV)).toBe(false);
  });

  it.each(['0.0.0.0', '0.1.2.3', '169.254.169.254', '224.0.0.1', '239.255.255.250', '255.255.255.255', '::1', 'fe80::1', '::ffff:192.168.1.5'])(
    'always refuses %s, even when an allowlist covers it',
    (ip) => {
      expect(isAllowedPrinterAddress(ip, parseIpv4CidrList('0.0.0.0/0'))).toBe(false);
    },
  );

  it('an empty allowlist allows nothing; a narrow one only its network', () => {
    expect(isAllowedPrinterAddress('192.168.1.5', [])).toBe(false);
    const shop = parseIpv4CidrList('192.168.1.0/24');
    expect(isAllowedPrinterAddress('192.168.1.200', shop)).toBe(true);
    expect(isAllowedPrinterAddress('192.168.2.1', shop)).toBe(false);
  });

  it('returns the first resolved address when every address is allowed', async () => {
    await expect(resolvePrinterAddress('printer', DEV, async () => ['192.168.1.5', '10.0.0.5'])).resolves.toBe('192.168.1.5');
  });

  it('refuses a host when any resolved address is public', async () => {
    await expect(resolvePrinterAddress('printer', DEV, async () => ['192.168.1.5', '8.8.8.8']))
      .rejects.toMatchObject({ reason: 'forbidden' });
  });

  it('reports an unresolvable host', async () => {
    const failing = async (): Promise<string[]> => {
      throw new Error('ENOTFOUND');
    };
    await expect(resolvePrinterAddress('nowhere', DEV, failing)).rejects.toBeInstanceOf(PrinterTargetError);
    await expect(resolvePrinterAddress('nowhere', DEV, async () => [])).rejects.toMatchObject({ reason: 'unresolved' });
  });

  it('resolves an IPv4 literal without DNS', async () => {
    await expect(resolvePrinterAddress('192.168.7.7', DEV)).resolves.toBe('192.168.7.7');
    await expect(resolvePrinterAddress('8.8.8.8', DEV)).rejects.toMatchObject({ reason: 'forbidden' });
  });
});
