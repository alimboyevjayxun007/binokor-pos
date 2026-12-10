/**
 * ADR-13 — printer address rules shared by the cash register form and its
 * tests. The backend validates the same way; this only gives early feedback.
 */
import { PRINTER_CONNECTION_SHORT } from '@/shared/types/domain';
import type { CashRegister } from '@/shared/types/domain';

/** Port that RAW/JetDirect network receipt printers listen on by default. */
export const DEFAULT_PRINTER_PORT = 9100;

const IPV4_OCTET = '(25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)';
const IPV4 = new RegExp(`^${IPV4_OCTET}(\\.${IPV4_OCTET}){3}$`);
const HOST_LABEL = '[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?';
const HOSTNAME = new RegExp(`^${HOST_LABEL}(\\.${HOST_LABEL})*$`);

/** IPv4 address or hostname. A dotted all-digit string must be a valid IPv4. */
export function isValidPrinterHost(value: string): boolean {
  const host = value.trim();
  if (!host || host.length > 253) return false;
  if (/^[\d.]+$/.test(host)) return IPV4.test(host);
  return HOSTNAME.test(host);
}

/** RAW/JetDirect range the backend allows (security hardening). */
export const MIN_PRINTER_PORT = 9100;
export const MAX_PRINTER_PORT = 9109;
export const PRINTER_PORT_MESSAGE = "Port 9100–9109 oralig'ida bo'lishi kerak";

/** Integer in 9100–9109. */
export function isValidPrinterPort(value: number): boolean {
  return Number.isInteger(value) && value >= MIN_PRINTER_PORT && value <= MAX_PRINTER_PORT;
}

/** "Tarmoq · 192.168.1.200:9100", "USB · XP_Q260", "Brauzer". */
export function printerConnectionText(
  register: Pick<CashRegister, 'printer_connection' | 'printer_host' | 'printer_port' | 'printer_name'>,
): string {
  const prefix = PRINTER_CONNECTION_SHORT[register.printer_connection];
  if (register.printer_connection === 'NETWORK' && register.printer_host) {
    return `${prefix} · ${register.printer_host}${register.printer_port ? `:${register.printer_port}` : ''}`;
  }
  if (register.printer_connection === 'USB' && register.printer_name) {
    return `${prefix} · ${register.printer_name}`;
  }
  return prefix;
}
