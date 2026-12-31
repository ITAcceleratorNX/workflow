/**
 * Договоры аренды: карточка, создание, правка и удаление.
 *
 * Договор принадлежит арендатору и относится к одному или нескольким его
 * офисам. После освобождения офиса договор остаётся у арендатора.
 */

import { db, ensureSchema } from "./db.js"
import { EstateError, readText, requireId } from "./estate.js"
import { discard } from "./files.js"
import { byPlace, contractEnded, officeRow } from "./occupancy.js"

/** Пустая дата допустима: у договора может не быть срока. */
function readDate(value, label) {
  const text = String(value ?? "").trim()
  if (!text) return null

  const date = /^\d{4}-\d{2}-\d{2}$/.test(text) ? new Date(`${text}T00:00:00Z`) : null
  /* 31 февраля Date переносит на март, поэтому сверяем с введённым. Год 0026 - опечатка */
  const valid =
    date && !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text) && text >= "1990" && text < "2100"
  if (!valid) throw new EstateError(`${label}: проверьте дату`)
  return text
}

function readContract(input) {
  /* Знак номера добавляет карточка: «№ 12» превратился бы в «Договор № № 12» */
  const number = readText(String(input.number ?? "").replace(/^\s*№\s*/, ""), "Номер договора", 60)
  if (!number) throw new EstateError("Укажите номер договора")

  const contract = {
    number,
    starts_on: readDate(input.starts_on, "Начало"),
    ends_on: readDate(input.ends_on, "Окончание"),
  }
  if (contract.starts_on && contract.ends_on && contract.ends_on < contract.starts_on) {
    throw new EstateError("Договор заканчивается раньше, чем начинается. Проверьте даты")
  }
  return contract
}

function readUnitIds(value) {
  const ids = [...new Set((Array.isArray(value) ? value : []).map((id) => requireId(id, "офис")))]
  if (ids.length === 0) throw new EstateError("Выберите хотя бы один офис")
  return ids
}

/** Чужой или уже освобождённый офис в договор не добавить. */
async function assertOccupied(sql, tenantId, unitIds) {
  if (unitIds.length === 0) return
  const rows = await sql`
    SELECT u.name, l.id AS lease_id
    FROM pm_units u
    LEFT JOIN pm_leases l ON l.unit_id = u.id AND l.tenant_id = ${tenantId} AND l.status = 'active'
    WHERE u.id IN ${sql(unitIds)}
  `
  if (rows.length !== unitIds.length) throw new EstateError("Офис не найден", 404)
  const foreign = rows.find((row) => !row.lease_id)
  if (foreign) {
    throw new EstateError(`Офис ${foreign.name} сейчас не занят этим арендатором. Откройте форму заново`)
  }
}

const linkUnits = (sql, contractId, unitIds) =>
  sql`INSERT INTO pm_contract_units ${sql(unitIds.map((unit_id) => ({ contract_id: contractId, unit_id })))}`

export async function getContract(idInput) {
  const id = requireId(idInput, "договор")

  await ensureSchema()
  const sql = db()
  const [row] = await sql`
    SELECT c.*, ${contractEnded(sql)} AS ended, t.name AS tenant_name
    FROM pm_contracts c
    JOIN pm_tenants t ON t.id = c.tenant_id
    WHERE c.id = ${id}
  `
  if (!row) throw new EstateError("Договор не найден", 404)

  const offices = await sql`
    SELECT u.id, u.name, u.area, u.building_id, u.archived_at,
      b.name AS building_name, f.name AS floor_name, k.label AS block_label, l.id AS lease_id
    FROM pm_contract_units cu
    JOIN pm_units u ON u.id = cu.unit_id
    JOIN pm_buildings b ON b.id = u.building_id
    JOIN pm_floors f ON f.id = u.floor_id
    JOIN pm_blocks k ON k.id = u.block_id
    LEFT JOIN pm_leases l ON l.unit_id = u.id AND l.tenant_id = ${row.tenant_id} AND l.status = 'active'
    WHERE cu.contract_id = ${id}
  `
  const documents = await sql`
    SELECT d.id, d.name, d.url, d.file_id, f.size_bytes
    FROM pm_contract_documents d
    LEFT JOIN pm_files f ON f.id = d.file_id
    WHERE d.contract_id = ${id}
    ORDER BY d.id
  `

  return {
    id,
    number: row.number,
    starts_on: row.starts_on,
    ends_on: row.ends_on,
    ended: row.ended,
    revision: Number(row.revision),
    tenant: { id: Number(row.tenant_id), name: row.tenant_name },
    offices: offices
      .map((office) => ({
        ...officeRow(office),
        archived: office.archived_at !== null,
        occupied: office.lease_id !== null,
      }))
      .sort(byPlace),
    documents: documents.map((document) => ({
      id: Number(document.id),
      name: document.name,
      url: document.url,
      file_id: document.file_id ? Number(document.file_id) : null,
      size: document.size_bytes ? Number(document.size_bytes) : null,
    })),
  }
}

/** Возвращает номер нового договора. */
export async function createContract(input) {
  const tenantId = requireId(input.tenant_id, "арендатор")
  const contract = readContract(input)
  const unitIds = readUnitIds(input.unit_ids)

  await ensureSchema()
  return db().begin(async (tx) => {
    const [tenant] = await tx`SELECT id FROM pm_tenants WHERE id = ${tenantId} AND archived_at IS NULL`
    if (!tenant) throw new EstateError("Арендатор не найден", 404)
    await assertOccupied(tx, tenantId, unitIds)

    const [row] = await tx`INSERT INTO pm_contracts ${tx({ tenant_id: tenantId, ...contract })} RETURNING id`
    await linkUnits(tx, row.id, unitIds)
    return Number(row.id)
  })
}

/** Возвращает номер изменённого договора. */
export async function updateContract(input) {
  const id = requireId(input.id, "договор")
  const revision = requireId(input.revision, "номер версии карточки")
  const contract = readContract(input)
  const unitIds = readUnitIds(input.unit_ids)

  await ensureSchema()
  return db().begin(async (tx) => {
    const [row] = await tx`SELECT tenant_id, revision FROM pm_contracts WHERE id = ${id} FOR UPDATE`
    if (!row) throw new EstateError("Договор не найден", 404)
    if (Number(row.revision) !== revision) {
      throw new EstateError("Данные изменились в другой вкладке. Закройте форму, проверьте карточку и повторите", 409)
    }

    /* Освобождённый офис остаётся в своём договоре, проверяем только добавленные */
    const linked = await tx`SELECT unit_id FROM pm_contract_units WHERE contract_id = ${id}`
    const linkedIds = new Set(linked.map((item) => Number(item.unit_id)))
    await assertOccupied(
      tx,
      row.tenant_id,
      unitIds.filter((unitId) => !linkedIds.has(unitId))
    )

    await tx`
      UPDATE pm_contracts SET ${tx(contract)}, revision = revision + 1, updated_at = now() WHERE id = ${id}
    `
    await tx`DELETE FROM pm_contract_units WHERE contract_id = ${id}`
    await linkUnits(tx, id, unitIds)
    return id
  })
}

/** Удаляет договор вместе с документами. Восстановить его нельзя. */
export async function deleteContract(input) {
  const id = requireId(input.id, "договор")

  await ensureSchema()
  const files = await db().begin(async (tx) => {
    const [row] = await tx`SELECT id FROM pm_contracts WHERE id = ${id} FOR UPDATE`
    if (!row) throw new EstateError("Договор уже удалён", 404)

    const documents = await tx`DELETE FROM pm_contract_documents WHERE contract_id = ${id} RETURNING file_id`
    const fileIds = documents.map((document) => document.file_id).filter(Boolean)
    await tx`DELETE FROM pm_contract_units WHERE contract_id = ${id}`
    await tx`DELETE FROM pm_contracts WHERE id = ${id}`
    if (fileIds.length === 0) return []
    return tx`DELETE FROM pm_files WHERE id IN ${tx(fileIds)} RETURNING object_key`
  })

  /* Файлы убираем после базы: при сбое выше договор останется целым */
  await Promise.all(files.map((file) => discard(file.object_key)))
  return id
}
