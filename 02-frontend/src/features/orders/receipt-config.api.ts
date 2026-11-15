/**
 * DE-FIX band 1 (D/E-bo'lim soha mutaxassisi qabul auditi, POS-02) — chekda
 * qonun talab qiladigan do'kon rekvizitlari. Ilgari `ReceiptPrint.tsx`
 * ichida `SHOP_NAME='BINOKOR'` QATTIQ KODLANGAN edi — endi backend
 * `GET /config/receipt`dan (`.env` orqali sozlanadigan) keladi.
 */
import { useQuery } from '@tanstack/react-query';
import { getItem } from '@/shared/lib/api';
import { qk } from '@/shared/lib/queryKeys';

export interface ReceiptConfig {
  legal_name: string;
  inn: string | null;
  address: string | null;
  phone: string | null;
  /** 943-son Qaror rekviziti. `null` — sozlanmagan (soxta raqam ko'rsatilmaydi). */
  fiscal_module_number: string | null;
}

/** `GET /config/receipt` — autentifikatsiyadan o'tgan har qanday rol uchun ochiq. */
export function useReceiptConfig() {
  return useQuery({
    queryKey: qk.config.receipt(),
    queryFn: () => getItem<ReceiptConfig>('/config/receipt'),
    // Sozlamalar sotuv davomida o'zgarmaydi — qayta-qayta so'ramaymiz.
    staleTime: 10 * 60_000,
  });
}
