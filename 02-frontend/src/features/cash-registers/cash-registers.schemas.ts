/** ADR-13 — form schemas of the cash register and store requisites forms. */
import { z } from 'zod';
import { PRINTER_CONNECTIONS } from '@/shared/types/domain';
import { isValidPrinterHost, isValidPrinterPort, PRINTER_PORT_MESSAGE } from './printer';

export const cashRegisterSchema = z
  .object({
    warehouse_id: z.string(),
    name: z.string().trim().min(1, 'Kassa nomini kiriting').max(100, 'Nom juda uzun'),
    printer_connection: z.enum(PRINTER_CONNECTIONS),
    printer_host: z.string().trim().max(255, 'Ko\'pi bilan 255 ta belgi'),
    printer_port: z.string().trim(),
    printer_name: z.string().trim().max(100, 'Ko\'pi bilan 100 ta belgi'),
    paper_width: z.enum(['58', '80']),
    serial_number: z.string().trim().max(50, 'Ko\'pi bilan 50 ta belgi'),
    fiscal_module_number: z.string().trim().max(50, 'Ko\'pi bilan 50 ta belgi'),
  })
  .superRefine((v, ctx) => {
    if (!v.warehouse_id) ctx.addIssue({ code: 'custom', path: ['warehouse_id'], message: 'Omborni tanlash shart' });
    if (v.printer_connection === 'NETWORK') {
      if (!v.printer_host) {
        ctx.addIssue({ code: 'custom', path: ['printer_host'], message: 'Printer IP manzilini kiriting' });
      } else if (!isValidPrinterHost(v.printer_host)) {
        ctx.addIssue({ code: 'custom', path: ['printer_host'], message: "IP manzil yoki host nomi noto'g'ri (masalan 192.168.1.200)" });
      }
      if (!v.printer_port) {
        ctx.addIssue({ code: 'custom', path: ['printer_port'], message: 'Portni kiriting' });
      } else if (!/^\d+$/.test(v.printer_port) || !isValidPrinterPort(Number(v.printer_port))) {
        ctx.addIssue({ code: 'custom', path: ['printer_port'], message: PRINTER_PORT_MESSAGE });
      }
    }
    if (v.printer_connection === 'USB' && !v.printer_name) {
      ctx.addIssue({ code: 'custom', path: ['printer_name'], message: 'Tizimdagi printer nomini kiriting' });
    }
  });

export type RegisterForm = z.infer<typeof cashRegisterSchema>;

export const requisitesSchema = z.object({
  legal_name: z.string().trim().max(200, 'Ko\'pi bilan 200 ta belgi'),
  inn: z
    .string()
    .trim()
    .refine((v) => v === '' || /^(\d{9}|\d{14})$/.test(v), {
      message: "STIR 9 ta, PINFL 14 ta raqamdan iborat bo'lishi kerak",
    }),
  address: z.string().trim().max(500, 'Ko\'pi bilan 500 ta belgi'),
  phone: z
    .string()
    .trim()
    .refine((v) => v === '' || /^\+?[\d\s()-]{5,20}$/.test(v), {
      message: "Telefon raqami noto'g'ri (masalan +998 90 123 45 67)",
    }),
});

export type RequisitesForm = z.infer<typeof requisitesSchema>;
