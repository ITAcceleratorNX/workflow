/**
 * Кто занимает офисы сейчас.
 *
 * Действующая аренда - строка pm_leases со status = 'active', у офиса она одна.
 * Срок берём только из договоров арендатора по этому офису: аренда не
 * заканчивается сама, офис освобождает менеджер.
 */

import { areaFromDb, compareOfficeNames } from "../../shared/area.js"

/** Сроки истекают по дате Алматы, а не по времени сервера. */
const today = (sql) => sql`(now() AT TIME ZONE 'Asia/Almaty')::date`

/** Действующая аренда по каждому занятому офису из списка. */
export async function loadLeases(sql, unitIds) {
  const leases = new Map()
  if (unitIds.length === 0) return leases

  const rows = await sql`
    SELECT l.id, l.unit_id, t.id AS tenant_id, t.name AS tenant_name
    FROM pm_leases l
    JOIN pm_tenants t ON t.id = l.tenant_id
    WHERE l.status = 'active' AND l.unit_id IN ${sql(unitIds)}
  `
  for (const row of rows) {
    leases.set(Number(row.unit_id), {
      id: Number(row.id),
      tenant: { id: Number(row.tenant_id), name: row.tenant_name },
      contracts: [],
      expired: false,
    })
  }
  if (leases.size === 0) return leases

  /* Договоры прежних арендаторов этого офиса не показываем */
  const contracts = await sql`
    SELECT cu.unit_id, c.id, c.number, c.ends_on, COALESCE(c.ends_on < ${today(sql)}, false) AS ended
    FROM pm_contract_units cu
    JOIN pm_contracts c ON c.id = cu.contract_id
    JOIN pm_leases l ON l.unit_id = cu.unit_id AND l.tenant_id = c.tenant_id AND l.status = 'active'
    WHERE cu.unit_id IN ${sql([...leases.keys()])}
    ORDER BY c.ends_on DESC NULLS FIRST, c.id DESC
  `
  for (const row of contracts) {
    leases.get(Number(row.unit_id))?.contracts.push({
      id: Number(row.id),
      number: row.number,
      ends_on: row.ends_on,
      ended: row.ended,
    })
  }

  /* Срок истёк, только если не осталось ни одного действующего договора */
  for (const lease of leases.values()) {
    lease.expired = lease.contracts.length > 0 && lease.contracts.every((contract) => contract.ended)
  }
  return leases
}

/** Офисы, которые арендатор занимает сейчас. */
export async function loadTenantOffices(sql, tenantId) {
  const rows = await sql`
    SELECT u.id, u.name, u.area, u.building_id, b.name AS building_name, f.name AS floor_name, k.label AS block_label
    FROM pm_leases l
    JOIN pm_units u ON u.id = l.unit_id
    JOIN pm_buildings b ON b.id = u.building_id
    JOIN pm_floors f ON f.id = u.floor_id
    JOIN pm_blocks k ON k.id = u.block_id
    WHERE l.tenant_id = ${tenantId} AND l.status = 'active'
  `
  const leases = await loadLeases(
    sql,
    rows.map((row) => Number(row.id))
  )

  return rows
    .map((row) => ({
      id: Number(row.id),
      name: row.name,
      area: areaFromDb(row.area),
      building_id: Number(row.building_id),
      building_name: row.building_name,
      floor_name: row.floor_name,
      block_label: row.block_label,
      expired: leases.get(Number(row.id))?.expired ?? false,
    }))
    .sort((a, b) => a.building_name.localeCompare(b.building_name, "ru") || compareOfficeNames(a.name, b.name))
}
