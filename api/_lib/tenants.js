/** Арендаторы: список, карточка, создание и правка. */

import { contactsColumn, readContact } from "./contacts.js"
import { db, ensureSchema } from "./db.js"
import { EstateError, readText, requireId } from "./estate.js"
import { loadTenantContracts, loadTenantOffices } from "./occupancy.js"

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function tenantRow(row) {
  return {
    id: Number(row.id),
    name: row.name,
    bin: row.bin,
    email: row.email,
    comment: row.comment,
    contacts: row.contacts,
    revision: Number(row.revision),
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

function readBin(value) {
  const digits = String(value ?? "").replace(/[\s-]/g, "")
  if (!digits) return null
  if (!/^\d{12}$/.test(digits)) throw new EstateError("БИН/ИИН должен состоять из 12 цифр")
  return digits
}

function readEmail(value) {
  const text = readText(value, "Email", 160)
  if (text && !EMAIL_PATTERN.test(text)) throw new EstateError("Проверьте адрес электронной почты")
  return text
}

function readTenant(input) {
  const name = readText(input.name, "Название", 200)
  if (!name) throw new EstateError("Укажите название или имя арендатора")

  return {
    name,
    bin: readBin(input.bin),
    email: readEmail(input.email),
    comment: readText(input.comment, "Комментарий", 2000),
  }
}

/** Повтор БИН/ИИН ловит уникальный индекс: проверка до записи пропустила бы две вкладки. */
async function explainDuplicate(sql, error, bin) {
  if (error?.code !== "23505") throw error
  const [other] = await sql`SELECT name FROM pm_tenants WHERE bin = ${bin} AND archived_at IS NULL`
  throw new EstateError(`Арендатор с таким БИН/ИИН уже есть${other ? `: ${other.name}` : ""}`)
}

export async function listTenants() {
  await ensureSchema()
  const sql = db()
  const rows = await sql`SELECT t.*, ${contactsColumn(sql)} FROM pm_tenants t WHERE t.archived_at IS NULL`
  /* Порядок букв в базе зависит от её локали, поэтому сортируем здесь */
  return rows.map(tenantRow).sort((a, b) => a.name.localeCompare(b.name, "ru", { numeric: true }) || a.id - b.id)
}

/** Карточка вместе с договорами и офисами, которые арендатор занимает сейчас. */
export async function getTenant(id) {
  const tenantId = requireId(id, "арендатор")

  await ensureSchema()
  const sql = db()
  const [row] = await sql`
    SELECT t.*, ${contactsColumn(sql)} FROM pm_tenants t WHERE t.id = ${tenantId} AND t.archived_at IS NULL
  `
  if (!row) throw new EstateError("Арендатор не найден", 404)
  return {
    ...tenantRow(row),
    offices: await loadTenantOffices(sql, tenantId),
    contracts: await loadTenantContracts(sql, tenantId),
  }
}

/** Создаёт арендатора, при желании сразу с первым контактным лицом. Возвращает его номер. */
export async function createTenant(input) {
  const tenant = readTenant(input)
  const contact = input.contact ? readContact(input.contact) : null

  await ensureSchema()
  const sql = db()
  try {
    return await sql.begin(async (tx) => {
      const [row] = await tx`INSERT INTO pm_tenants ${tx(tenant)} RETURNING id`
      if (contact) await tx`INSERT INTO pm_tenant_contacts ${tx({ tenant_id: row.id, ...contact })}`
      return Number(row.id)
    })
  } catch (error) {
    return explainDuplicate(sql, error, tenant.bin)
  }
}

/** Возвращает номер изменённого арендатора. */
export async function updateTenant(input) {
  const id = requireId(input.id, "арендатор")
  const revision = requireId(input.revision, "номер версии карточки")
  const tenant = readTenant(input)

  await ensureSchema()
  const sql = db()
  let row
  try {
    ;[row] = await sql`
      UPDATE pm_tenants
      SET ${sql(tenant)}, revision = revision + 1, updated_at = now()
      WHERE id = ${id} AND archived_at IS NULL AND revision = ${revision}
      RETURNING id
    `
  } catch (error) {
    return explainDuplicate(sql, error, tenant.bin)
  }

  if (!row) {
    await getTenant(id)
    throw new EstateError("Данные изменились в другой вкладке. Закройте форму, проверьте карточку и повторите", 409)
  }
  return id
}
