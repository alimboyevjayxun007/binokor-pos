import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

/**
 * PRM-01 (ACCEPTANCE-2.md, A.5) — the permission catalogue: every permission code
 * of the system. Seeded with the 50 codes of the B.1 table in
 * `docs/ishlar/PRM-RUXSATLAR.md` (`04-database/sql/28-permissions-model.sql`,
 * `01-schema.sql`): 46 come from the default matrix of the store endpoints and 4
 * are SUPERADMIN-only platform codes (review of 2026-11-25: the "49"/"45" in the
 * document was an arithmetic slip, code and seed have 50/46).
 *
 * `code` is a natural primary key (for example `products.create`); no surrogate
 * `id` is needed because the code itself is a stable, readable identifier.
 */
@Entity('permissions')
export class Permission {
  @PrimaryColumn({ type: 'varchar', length: 60 })
  code: string;

  @Column({ type: 'text' })
  description: string;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;
}
