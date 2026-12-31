/**
 * Аренда офиса: назначить арендатора и освободить офис.
 *
 * Структуру бизнес-центра это не меняет, поэтому revision не нужна: занятость
 * проверяется под блокировкой офиса, а освобождается именно та аренда,
 * которую видел менеджер.
 */

import { db, ensureSchema } from "./db.js"
import { EstateError, assertUnitsFree, requireId } from "./estate.js"

/** Возвращает номер бизнес-центра. */
export async function assignTenant(input) {
  const unitId = requireId(input.unit_id, "офис")
  const tenantId = requireId(input.tenant_id, "арендатор")

  await ensureSchema()
  return db().begin(async (tx) => {
    const [unit] = await tx`SELECT * FROM pm_units WHERE id = ${unitId} FOR UPDATE`
    if (!unit || unit.archived_at) throw new EstateError("Офис не найден", 404)

    const [tenant] = await tx`SELECT id FROM pm_tenants WHERE id = ${tenantId} AND archived_at IS NULL`
    if (!tenant) throw new EstateError("Арендатор не найден", 404)

    await assertUnitsFree(tx, [unit])
    await tx`INSERT INTO pm_leases (unit_id, tenant_id, status) VALUES (${unitId}, ${tenantId}, 'active')`
    return Number(unit.building_id)
  })
}

/** Возвращает номер бизнес-центра. Запись об аренде остаётся в истории. */
export async function releaseUnit(input) {
  const leaseId = requireId(input.id, "номер аренды")

  await ensureSchema()
  const [lease] = await db()`
    UPDATE pm_leases l
    SET status = 'ended', released_at = now(), updated_at = now()
    FROM pm_units u
    WHERE l.id = ${leaseId} AND l.status = 'active' AND u.id = l.unit_id
    RETURNING u.building_id
  `
  if (!lease) throw new EstateError("Этот офис уже освободили в другой вкладке", 409)
  return Number(lease.building_id)
}
