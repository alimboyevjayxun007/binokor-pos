/**
 * POS-04 (ACCEPTANCE.md, E-bo'lim) — QQS (QQS/VAT) hisob-kitobi.
 *
 * O'zbekiston chakana savdosida narx yorliqlari ODATDA QQS BILAN
 * ko'rsatiladi ("ichidan", `products.price_includes_vat` standart
 * qiymati `true`, `19-pos-tax.sql`) — kassadagi narx QQSni o'z ichiga
 * oladi. Shu holatda QQS summasi narxning ICHIDAN ajratiladi, mijoz
 * to'laydigan summa (`totalPrice`) O'ZGARMAYDI — faqat shu summaning
 * qancha qismi QQS ekani hisoblanadi (soliq hisobotlari/fiskal chek
 * uchun kerak).
 *
 * `priceIncludesVat=false` (QQS narxga USTIDAN qo'shiladi) — kamdan-kam
 * holat (masalan eksport yoki alohida shartnoma), bu holda QQS narxga
 * QO'SHILADI va qaytariladigan `totalPrice` QQSni o'z ichiga oladi (mijoz
 * ko'proq to'laydi). Qaysi rejim ishlatilishi mahsulot darajasida
 * (`products.price_includes_vat`) qo'llaniladi — global emas, shuning
 * uchun bitta sotuvda turli mahsulotlar turli rejimda bo'lishi mumkin.
 *
 * `vatPercent=0` ("ozod"/imtiyozli tovar yoki soddalashtirilgan 6% rejim
 * o'rniga 0 qo'yilgan tovar) — ikkala holatda ham `vatAmount=0`, maxsus
 * holat kerak emas (bo'linish har doim `1 + 0/100 = 1` bilan xavfsiz).
 */
import { PriceType } from '../database/entities/enums.js';

export interface VatLineResult {
  /** Mijozga chiqariladigan yakuniy summa (QQSni o'z ichiga oladi). */
  totalPrice: number;
  /** Shu summaning QQSga tegishli qismi — alohida MUHRLANADI (sotuv keyin o'zgarmasligi uchun). */
  vatAmount: number;
}

const round2 = (value: number): number => Math.round(value * 100) / 100;

/**
 * Bitta sotuv qatori uchun QQS summasini hisoblaydi.
 *
 * @param baseTotal — `quantity * unitPrice` (hali QQS ustida ishlov
 *   berilmagan, "ustidan" rejimda QQSsiz, "ichidan" rejimda QQS bilan).
 * @param vatPercent — mahsulotning sotuv paytidagi QQS stavkasi (snapshot).
 * @param priceIncludesVat — mahsulotning sotuv paytidagi narx rejimi (snapshot).
 */
export function computeLineVat(
  baseTotal: number,
  vatPercent: number,
  priceIncludesVat: boolean,
): VatLineResult {
  if (priceIncludesVat) {
    const vatAmount = round2(baseTotal - baseTotal / (1 + vatPercent / 100));
    return { totalPrice: round2(baseTotal), vatAmount };
  }
  const vatAmount = round2(baseTotal * (vatPercent / 100));
  return { totalPrice: round2(baseTotal + vatAmount), vatAmount };
}

/**
 * DE-FIX band 2 (D/E-bo'lim soha mutaxassisi qabul auditi, RET-02/POS-04) —
 * B2B/ulgurji mijozga QQSsiz narx mexanizmi.
 *
 * MUAMMO: `price_includes_vat` ilgari FAQAT mahsulot darajasida edi —
 * yuridik/ulgurji mijozga hisob-faktura chiqarilganda narx QQS BILAN
 * ko'rsatilib qolardi (chakana bilan bir xil), bu noto'g'ri soliq hisobiga
 * olib kelishi mumkin edi. Har safar mahsulot sozlamasini qo'lda
 * almashtirish amaliy emas — bitta mahsulot ham chakana, ham ulgurji
 * xaridorga sotiladi.
 *
 * QAROR (mening tanlovim — hisobotda ham izohlangan): MIJOZ TOIFASI
 * (`customers.price_type`) `products.price_includes_vat`dan USTUN.
 * Sabab — QQS ko'rsatilish REJIMI xaridor turi bilan belgilanadi (yakka
 * tartibdagi iste'molchiga narx yorlig'ida QQS BILAN ko'rsatiladi — bu
 * O'zbekiston chakana savdosi amaliyoti; yuridik shaxsga chiqariladigan
 * hisob-faktura QQSni ALOHIDA, narx USTIDAN ko'rsatishi SHART), mahsulotning
 * o'zi bunga aralashmaydi. Agar aksincha (mahsulot ustun) qilinsa, bitta
 * mahsulotni ham chakana, ham ulgurji sotish uchun ikkita alohida
 * mahsulot yozuvi yoki har safar qo'lda sozlama almashtirish kerak
 * bo'lardi — aynan shu amaliy emaslik soha mutaxassisi topilmasining
 * o'zagi edi.
 *
 * `ULGURJI` — har doim `false` qaytaradi (QQS narxga USTIDAN qo'shiladi,
 * `computeLineVat`). `CHAKANA`/`USTA` — mahsulotning o'z sozlamasi
 * (`productIncludesVat`) o'ZGARISHSIZ qo'llaniladi (standart holatda
 * `true` — regress yo'q, `ORDERS.create()`dagi avvalgi xatti-harakat
 * saqlanadi).
 */
export function resolvePriceIncludesVat(
  customerPriceType: PriceType,
  productIncludesVat: boolean,
): boolean {
  if (customerPriceType === PriceType.ULGURJI) return false;
  return productIncludesVat;
}
