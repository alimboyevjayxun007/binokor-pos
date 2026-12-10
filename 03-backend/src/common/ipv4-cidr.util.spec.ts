import { describe, expect, it } from 'vitest';
import { ipv4ToNumber, isIpv4InCidrs, parseIpv4Cidr, parseIpv4CidrList } from './ipv4-cidr.util.js';

describe('ipv4-cidr.util', () => {
  it('converts IPv4 to an unsigned number', () => {
    expect(ipv4ToNumber('0.0.0.0')).toBe(0);
    expect(ipv4ToNumber('255.255.255.255')).toBe(0xffffffff);
    expect(ipv4ToNumber('192.168.1.1')).toBe(0xc0a80101);
  });

  it('parses and normalises a CIDR', () => {
    expect(parseIpv4Cidr('192.168.1.77/24')).toMatchObject({ base: 0xc0a80100, mask: 0xffffff00 });
    expect(parseIpv4Cidr('0.0.0.0/0')).toMatchObject({ base: 0, mask: 0 });
    expect(parseIpv4Cidr('10.0.0.1/32')).toMatchObject({ mask: 0xffffffff });
  });

  it.each(['192.168.1.0', '192.168.1.0/33', '300.0.0.0/8', 'a.b.c.d/8', '10.0.0.0/-1', '::1/128'])('rejects %j', (text) => {
    expect(parseIpv4Cidr(text)).toBeNull();
  });

  it('parses a list, ignores blanks and throws on an invalid item', () => {
    expect(parseIpv4CidrList('')).toEqual([]);
    expect(parseIpv4CidrList(' 10.0.0.0/8 , ,192.168.0.0/16')).toHaveLength(2);
    expect(() => parseIpv4CidrList('10.0.0.0/8,lan')).toThrow('Invalid IPv4 CIDR: lan');
  });

  it('matches addresses against the networks', () => {
    const cidrs = parseIpv4CidrList('172.16.0.0/12,127.0.0.0/8');
    expect(isIpv4InCidrs('172.31.255.255', cidrs)).toBe(true);
    expect(isIpv4InCidrs('172.32.0.0', cidrs)).toBe(false);
    expect(isIpv4InCidrs('127.5.5.5', cidrs)).toBe(true);
    expect(isIpv4InCidrs('::1', cidrs)).toBe(false);
  });
});
