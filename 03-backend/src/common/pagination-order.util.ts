/**
 * Stable ordering for paginated queries.
 *
 * Every page is a separate `ORDER BY ... LIMIT ... OFFSET` query. If the sort key
 * is not unique, PostgreSQL may return tied rows in a different order each time,
 * so a row can show up on two pages while another one is never listed. Appending
 * the primary key as a secondary key makes the order deterministic without
 * changing the primary sort.
 *
 * A helper is needed because TypeORM keeps `orderBys` keyed by column: calling
 * `addOrderBy` for a column that is already sorted overwrites its direction
 * (for example with `sortBy=id`).
 */
import type { ObjectLiteral, SelectQueryBuilder } from 'typeorm';

/**
 * Appends `idColumn` (unique, with its query alias, e.g. `'p.id'`) as a tie-breaker.
 * In aggregate queries it must be part of the GROUP BY keys. Does nothing when
 * the column is already in the ORDER BY.
 */
export function addStableOrder<Entity extends ObjectLiteral>(
  qb: SelectQueryBuilder<Entity>,
  idColumn: string,
  order: 'ASC' | 'DESC',
): SelectQueryBuilder<Entity> {
  if (Object.hasOwn(qb.expressionMap.orderBys, idColumn)) return qb;
  return qb.addOrderBy(idColumn, order);
}
