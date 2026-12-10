import { isIPv4 } from 'node:net';

/** An IPv4 network: `base` is the masked network address as an unsigned 32-bit number. */
export interface Ipv4Cidr {
  base: number;
  mask: number;
  text: string;
}

export function ipv4ToNumber(ip: string): number {
  return ip
    .split('.')
    .reduce((acc, octet) => ((acc << 8) | Number(octet)) >>> 0, 0);
}

function prefixMask(bits: number): number {
  return bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
}

/** Parses `a.b.c.d/n` (n 0-32); `null` when the text is not such a CIDR. */
export function parseIpv4Cidr(text: string): Ipv4Cidr | null {
  const match = /^([\d.]+)\/(\d{1,2})$/.exec(text.trim());
  if (!match || !isIPv4(match[1]!)) return null;
  const bits = Number(match[2]);
  if (bits > 32) return null;
  const mask = prefixMask(bits);
  return {
    base: (ipv4ToNumber(match[1]!) & mask) >>> 0,
    mask,
    text: text.trim(),
  };
}

/**
 * Parses a comma-separated CIDR list; blank items are ignored, so `''` is an
 * empty list. Throws on the first invalid item (used by the env validation).
 */
export function parseIpv4CidrList(value: string): Ipv4Cidr[] {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '')
    .map((item) => {
      const cidr = parseIpv4Cidr(item);
      if (!cidr) throw new Error(`Invalid IPv4 CIDR: ${item}`);
      return cidr;
    });
}

export function isIpv4InCidrs(ip: string, cidrs: readonly Ipv4Cidr[]): boolean {
  if (!isIPv4(ip)) return false;
  const value = ipv4ToNumber(ip);
  return cidrs.some((cidr) => (value & cidr.mask) >>> 0 === cidr.base);
}
