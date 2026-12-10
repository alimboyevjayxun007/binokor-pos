import { lookup as dnsLookup } from 'node:dns/promises';
import { isIPv4 } from 'node:net';
import { isIpv4InCidrs, parseIpv4CidrList, type Ipv4Cidr } from '../../common/ipv4-cidr.util.js';

/** Raw ESC/POS port of most network receipt printers ("JetDirect"). */
export const DEFAULT_PRINTER_PORT = 9100;

const IPV4_OCTET = '(25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)';
const IPV4 = new RegExp(`^${IPV4_OCTET}(\\.${IPV4_OCTET}){3}$`);
const HOSTNAME_LABEL = '[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?';
const HOSTNAME = new RegExp(`^${HOSTNAME_LABEL}(?:\\.${HOSTNAME_LABEL})*$`);

/**
 * `printer_host` format: an IPv4 dotted quad (each octet 0-255) or an RFC-1123
 * host name, at most 255 characters. A purely numeric dotted value must be a
 * valid IPv4 address (`999.1.1.1` is rejected, not taken as a host name).
 */
export function isValidPrinterHost(value: string): boolean {
  if (value.length === 0 || value.length > 255) return false;
  if (/^[\d.]+$/.test(value)) return IPV4.test(value);
  return HOSTNAME.test(value);
}

/** Raw/JetDirect ports a receipt printer may listen on (`printer_port` range). */
export const PRINTER_PORT_MIN = 9100;
export const PRINTER_PORT_MAX = 9109;

/** Never reachable, whatever `PRINTER_TEST_ALLOWED_CIDRS` says. */
const ALWAYS_REFUSED: readonly Ipv4Cidr[] = parseIpv4CidrList('0.0.0.0/8,169.254.0.0/16,224.0.0.0/3');

/**
 * True when `ip` is an IPv4 address inside one of the `allowed` networks
 * (`PRINTER_TEST_ALLOWED_CIDRS`). 0.0.0.0/8, link-local 169.254/16 (cloud
 * metadata), multicast/reserved 224.0.0.0/3 and every IPv6 address are refused
 * even when listed.
 */
export function isAllowedPrinterAddress(ip: string, allowed: readonly Ipv4Cidr[]): boolean {
  if (!isIPv4(ip)) return false;
  if (isIpv4InCidrs(ip, ALWAYS_REFUSED)) return false;
  return isIpv4InCidrs(ip, allowed);
}

export type AddressLookup = (host: string) => Promise<string[]>;

/** DNS answers slower than this are treated as "unresolved". */
export const PRINTER_LOOKUP_TIMEOUT_MS = 3000;

/** IPv4 addresses of `host` (an IPv4 literal resolves to itself), within `PRINTER_LOOKUP_TIMEOUT_MS`. */
export const lookupIPv4: AddressLookup = async (host) => {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('DNS lookup timeout')), PRINTER_LOOKUP_TIMEOUT_MS);
  });
  try {
    const results = await Promise.race([dnsLookup(host, { family: 4, all: true }), timeout]);
    return results.map((result) => result.address);
  } finally {
    clearTimeout(timer);
  }
};

export class PrinterTargetError extends Error {
  constructor(public readonly reason: 'unresolved' | 'forbidden') {
    super(reason);
  }
}

/**
 * SSRF guard: resolves `host` (IPv4 only) and returns the address to connect
 * to. Every resolved address must be allowed (`isAllowedPrinterAddress`), otherwise the
 * whole host is refused; the caller connects to the returned IP, not the
 * name, so a second DNS answer cannot redirect the connection.
 */
export async function resolvePrinterAddress(
  host: string,
  allowed: readonly Ipv4Cidr[],
  lookup: AddressLookup = lookupIPv4,
): Promise<string> {
  let addresses: string[];
  try {
    addresses = await lookup(host);
  } catch {
    throw new PrinterTargetError('unresolved');
  }
  if (addresses.length === 0) throw new PrinterTargetError('unresolved');
  if (!addresses.every((ip) => isAllowedPrinterAddress(ip, allowed))) {
    throw new PrinterTargetError('forbidden');
  }
  return addresses[0]!;
}
