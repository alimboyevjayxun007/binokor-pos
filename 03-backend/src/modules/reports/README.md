# reports moduli

## GET /reports/abc (ADR-17)

ABC (Pareto) tahlil: `dimension=product|category|customer`, `metric=revenue|profit|quantity`,
`from`/`to` (YYYY-MM-DD, majburiy), `aShare` (default 80), `bShare` (default 95), ixtiyoriy `warehouseId`.

- Ruxsat: `reports.abc` (ADMIN, MENEJER). `metric=profit` qo'shimcha `reports.stock`,
  `dimension=customer` qo'shimcha `customers.read` talab qiladi, aks holda 403.
- Kunlar Asia/Tashkent bo'yicha (`from` 00:00 dan `to` kunining oxirigacha), bekor qilingan sotuvlar hisobga olinmaydi.
- Tushum — chegirma hisobga olingan (prorated); foyda = tushum - miqdor * `order_items.purchase_price` (sotuv paytidagi tannarx).
- Qiymat kamayish tartibida (tenglikda nom bo'yicha). Element o'zidan OLDINGI kumulyativ ulush `aShare` dan kichik bo'lsa A,
  `bShare` dan kichik bo'lsa B, aks holda C; qiymati 0 yoki manfiy elementlar doim C va `total` ga kirmaydi.
- Mijoz o'lchovida mijozsiz sotuvlar kirmaydi. Sahifalash yo'q (butun ro'yxat). Toza hisob: `abc-math.util.ts`.
