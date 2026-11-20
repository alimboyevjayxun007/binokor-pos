import {
  Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from './user.entity.js';
import { Store } from './store.entity.js';

/**
 * SYS-02 — Audit jurnali (PROBLEM_FIX_27_10_2026.md, BOSQICH 4).
 *
 * Barcha o'zgartiruvchi so'rovlar (POST/PATCH/PUT/DELETE) va login
 * muvaffaqiyat/xato holatlari shu jadvalga yoziladi — "kim, qachon, nimani
 * o'zgartirdi" savoliga javob berish uchun (ichki o'g'irlik/firibgarlikni
 * aniqlash). Parol/token kabi maxfiy maydonlar `summary` ga tushmaydi
 * (`AuditInterceptor` ularni oldindan tozalaydi).
 *
 * Migratsiya: `04-database/sql/04-audit-log.sql` (va `01-schema.sql` oxiri).
 *
 * `idx_audit_logs_entity_created` — SYS-02 soha mutaxassisi auditi (A++
 * 1-band, `04-database/sql/07-audit-index.sql`): "shu mahsulot (entity_id)
 * tarixi sana (created_at) bo'yicha" so'rovi uchun birlashtirilgan indeks.
 * Eski 2-ustunli `(entity, entity_id)` indeksi shu indeksning chap prefiksi
 * bilan qoplangani uchun ALOHIDA yaratilmaydi.
 *
 * AUD-01/A.7 (ACCEPTANCE-2.md, Bosqich 1) — `store_id` qo'shildi, lekin
 * NULLABLE: do'kon darajasidagi amal uchun to'ldiriladi, platforma
 * darajasidagi amal (masalan superadmin tomonidan do'kon yaratish — hali
 * Bosqich-1 doirasida EMAS) uchun `NULL` qoladi. `GET /audit-logs` ADMIN
 * uchun bu ustun bo'yicha SO'ZSIZ filtrlanadi (`AuditLogsService.findAll`).
 */
@Entity('audit_logs')
@Index('idx_audit_logs_entity_created', ['entity', 'entity_id', 'created_at'])
export class AuditLog {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ type: 'int', nullable: true })
  user_id: number | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'user_id' })
  user: User | null;

  @Index()
  @Column({ type: 'int', nullable: true })
  store_id: number | null;

  @ManyToOne(() => Store, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'store_id' })
  store: Store | null;

  /** Harakat vaqtidagi rol — keyinchalik foydalanuvchi roli o'zgarsa ham tarix buzilmaydi. */
  @Column({ type: 'varchar', length: 20, nullable: true })
  user_role: string | null;

  /** Masalan: CREATE, UPDATE, DELETE, LOGIN_SUCCESS, LOGIN_FAILED, REGISTER */
  @Column({ type: 'varchar', length: 30 })
  action: string;

  /**
   * Modul/jadval nomi, masalan: products, orders, auth. Alohida bir ustunli
   * indeks YO'Q — klass darajasidagi `idx_audit_logs_entity_created`
   * (`entity, entity_id, created_at`) uning prefiksi sifatida yetarli.
   */
  @Column({ type: 'varchar', length: 50 })
  entity: string;

  @Column({ type: 'varchar', length: 50, nullable: true })
  entity_id: string | null;

  @Column({ type: 'varchar', length: 10 })
  method: string;

  @Column({ type: 'varchar', length: 255 })
  path: string;

  @Column({ type: 'int' })
  status_code: number;

  @Column({ type: 'varchar', length: 64, nullable: true })
  ip_address: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  user_agent: string | null;

  /** Maxfiy maydonlarsiz (parol/token) qisqa JSON xulosa. */
  @Column({ type: 'text', nullable: true })
  summary: string | null;

  /**
   * O'zgarishdan OLDINGI holat — faqat o'zgargan maydonlar (masalan
   * `{"sale_price": 65000}`). `CREATE` uchun hamisha `null`. Maxfiy
   * maydonlar (`password`, `token` va h.k.) hech qachon bu yerga tushmaydi
   * (`AuditInterceptor.deepStripSensitive`). Migratsiya:
   * `04-database/sql/06-audit-old-new.sql`.
   */
  @Column({ type: 'jsonb', nullable: true })
  old_value: Record<string, unknown> | null;

  /** O'zgarishdan KEYINGI holat — faqat o'zgargan maydonlar. `DELETE` uchun hamisha `null`. */
  @Column({ type: 'jsonb', nullable: true })
  new_value: Record<string, unknown> | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;
}
