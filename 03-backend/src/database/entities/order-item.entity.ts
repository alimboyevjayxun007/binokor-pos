import { Check, Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Order } from './order.entity.js';
import { Product } from './product.entity.js';
import { Unit } from './unit.entity.js';
import { numericTransformer } from './numeric.transformer.js';

/** Brief 4.11 — sotuv tarkibi */
@Entity('order_items')
@Check('"quantity" > 0')
export class OrderItem {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  order_id: number;

  @ManyToOne(() => Order, (order) => order.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'order_id' })
  order: Order;

  @Column({ type: 'int' })
  product_id: number;

  @ManyToOne(() => Product, (product) => product.order_items, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'product_id' })
  product: Product;

  /**
   * RET-01 — miqdor sotuv paytida KASSIR TANLAGAN birlikda saqlanadi
   * (masalan "qop"), `unit_id` shu birlikni ko'rsatadi. Bazaviy birlikdagi
   * qoldiqdan ayirilgan haqiqiy miqdor bu ustunda EMAS — `OrdersService`
   * `quantity * unit_conversions.factor_to_base` orqali hisoblaydi va
   * faqat `stock.quantity`/`stock_movements.quantity`ga yozadi.
   */
  @Column({ type: 'numeric', precision: 14, scale: 3, transformer: numericTransformer })
  quantity: number;

  /** RET-01 — sotuv paytida tanlangan birlik (konvertatsiyasi yo'q mahsulotda — bazaviy birlik). */
  @Column({ type: 'int' })
  unit_id: number;

  @ManyToOne(() => Unit, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'unit_id' })
  unit: Unit;

  /**
   * Narx sotuv paytidagi holatda saqlanadi. Mahsulot narxi keyin o'zgarsa,
   * eski sotuv summasi o'zgarmasligi kerak.
   */
  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericTransformer })
  unit_price: number;

  /**
   * DE-FIX band 3 (D/E-bo'lim soha mutaxassisi qabul auditi, RET-02/SYS-02) —
   * "standart" narx: mijoz narx toifasi (`PriceType`) bo'yicha avtomatik
   * hisoblangan narx, kassir `unit_price`ni qo'lda o'ZGARTIRMAGANDA
   * `unit_price` bilan TENG. Kassir qo'lda boshqa narx kiritsa
   * (`unit_price !== list_price`) — bu ustun orqali farq KEYIN HAM
   * ko'rinadi (frontend ADMIN/MENEJERga chizib ko'rsatadi,
   * `OrdersService.create` esa shu farqni `PRICE_OVERRIDE` audit yozuvi
   * bilan birga yozadi — "standart narx X edi, kassir Y kiritdi"). Eski
   * (migratsiyadan oldingi) yozuvlarda backfill qilingan — tarix uchun
   * `unit_price`ga teng (override bo'lmagan deb qabul qilinadi).
   */
  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0, transformer: numericTransformer })
  list_price: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericTransformer })
  total_price: number;

  /**
   * DAT-02 — tarixiy tannarx (COGS) snapshoti: sotuv paytidagi
   * `product.purchase_price` shu ustunga MUHRLANADI (`OrdersService.create`).
   * Mahsulotning joriy tannarxi keyin o'zgarsa, bu qiymat O'ZGARMAYDI —
   * `ReportsService` foyda hisobi aynan shu ustundan foydalanadi, bugungi
   * narxdan emas. Eski (migratsiyadan oldingi) yozuvlarda `DEFAULT 0` —
   * tarix tiklanmaydi, bu kutilgan cheklov (ACCEPTANCE.md DAT-02).
   */
  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0, transformer: numericTransformer })
  purchase_price: number;

  /**
   * POS-04 — mahsulotning sotuv paytidagi QQS stavkasi MUHRLANADI
   * (DAT-02 `purchase_price` bilan BIR XIL naqsh): mahsulot QQS stavkasi
   * keyin o'zgarsa, bu sotuvning tarixiy soliq hisobi O'ZGARMAYDI.
   */
  @Column({ type: 'numeric', precision: 5, scale: 2, default: 0, transformer: numericTransformer })
  vat_percent: number;

  /**
   * POS-04 — shu qatorning `total_price` summasidagi QQS qismi
   * (`common/vat.util.ts` — `computeLineVat`, `OrdersService.create`da
   * hisoblanadi va MUHRLANADI). Soliq hisobotlari (`ReportsService`) va
   * fiskal chek uchun kerak.
   */
  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0, transformer: numericTransformer })
  vat_amount: number;
}
