/** `addStableOrder` appends a tie-breaker without overriding an existing sort. */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { DataSource } from 'typeorm';
import { Product } from '../database/entities/index.js';
import { createTestDataSource } from '../../test/helpers/test-datasource.js';
import { addStableOrder } from './pagination-order.util.js';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const MODULES_DIR = join(HERE, '..', 'modules');

describe('PAG-01 — addStableOrder()', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await createTestDataSource();
  }, 60_000);

  afterAll(async () => {
    await dataSource.destroy();
  });

  function builder() {
    return dataSource.getRepository(Product).createQueryBuilder('p');
  }

  it("birlamchi saralashdan KEYIN `id` ustunini ikkinchi kalit qilib qo'shadi", () => {
    const qb = builder().orderBy('p.created_at', 'DESC');
    addStableOrder(qb, 'p.id', 'DESC');

    expect(qb.expressionMap.orderBys).toEqual({ 'p.created_at': 'DESC', 'p.id': 'DESC' });
    expect(qb.getQuery()).toMatch(/ORDER BY\s+"p"\."created_at"\s+DESC,\s+"p"\."id"\s+DESC/);
  });

  it("birlamchi saralash ustuni va yo'nalishini O'ZGARTIRMAYDI", () => {
    const qb = builder().orderBy('p.name', 'ASC');
    addStableOrder(qb, 'p.id', 'ASC');

    const [first] = Object.keys(qb.expressionMap.orderBys);
    expect(first).toBe('p.name');
    expect(qb.expressionMap.orderBys['p.name']).toBe('ASC');
  });

  it("birlamchi saralash ALLAQACHON `id` bo'lsa, yo'nalishni USTIDAN YOZMAYDI", () => {
    const qb = builder().orderBy('p.id', 'DESC');
    addStableOrder(qb, 'p.id', 'ASC');

    expect(qb.expressionMap.orderBys).toEqual({ 'p.id': 'DESC' });
    expect(qb.getQuery()).toMatch(/ORDER BY\s+"p"\."id"\s+DESC/);
    expect(qb.getQuery()).not.toMatch(/ASC/);

    const naive = builder().orderBy('p.id', 'DESC').addOrderBy('p.id', 'ASC');
    expect(naive.expressionMap.orderBys).toEqual({ 'p.id': 'ASC' });
  });

  it("boshqa ustunlar bo'lsa ham `id` OXIRIGA qo'shiladi (ko'p kalitli tartib)", () => {
    const qb = builder().orderBy('p.is_active', 'DESC').addOrderBy('p.name', 'ASC');
    addStableOrder(qb, 'p.id', 'DESC');

    expect(Object.keys(qb.expressionMap.orderBys)).toEqual(['p.is_active', 'p.name', 'p.id']);
  });
});


function listServiceFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === 'dist') continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) listServiceFiles(full, acc);
    else if (entry.endsWith('.service.ts')) acc.push(full);
  }
  return acc;
}

describe('PAG-01 — statik darvoza: sahifalanadigan so\'rovda barqaror kalit SHART', () => {
  it("`.orderBy(` + sahifalash bo'lgan HAR BIR xizmat faylida barqaror kalit bor", () => {
    const files = listServiceFiles(MODULES_DIR).filter((f) => !f.endsWith('.spec.ts'));
    expect(files.length).toBeGreaterThan(0);

    const offenders: string[] = [];
    for (const file of files) {
      const content = readFileSync(file, 'utf8');
      const hasOrderBy = content.includes('.orderBy(');
      const hasPagination = /\.(offset|limit|skip|take)\(/.test(content);
      if (!hasOrderBy || !hasPagination) continue;

      const hasStableKey = content.includes('addStableOrder(') || content.includes('.addOrderBy(');
      if (!hasStableKey) offenders.push(file.slice(file.indexOf('src/')));
    }

    expect(offenders).toEqual([]);
  });
});
