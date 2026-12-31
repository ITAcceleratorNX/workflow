/** Арендаторы: список, карточка, создание и правка. */

import { db, ensureSchema } from "./db.js"
import { EstateError, requireId } from "./estate.js"
import { loadTenantOffices } from "./occupancy.js"

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function tenantRow(row) {
  return {
    id: Number(row.id),
    name: row.name,
    bin: row.bin,
    contact_name: row.contact_name,
    phone: row.phone,
    email: row.email,
    comment: row.comment,
    revision: Number(row.revision),
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

/** Слишком длинный текст отклоняем: обрезать молча значит потерять часть введённого. */
function readText(value, label, max) {
  const text = String(value ?? "").trim()
  if (text.length > max) throw new EstateError(`${label}: не больше ${max} символов`)
  return text || null
}

function readBin(value) {
  const digits = String(value ?? "").replace(/[\s-]/g, "")
  if (!digits) return null
  if (!/^\d{12}$/.test(digits)) throw new EstateError("БИН/ИИН должен состоять из 12 цифр")
  return digits
}

/** Казахстанский номер храним как +7XXXXXXXXXX, как в заявках. Остальные - как ввели. */
function readPhone(value) {
  const text = readText(value, "Телефон", 40)
  if (!text) return null

  const digits = text.replace(/\D/g, "")
  if (digits.length < 5) throw new EstateError("Проверьте номер телефона")
  if (/^[+\d\s()-]+$/.test(text)) {
    if (/^[78]\d{10}$/.test(digits)) return `+7${digits.slice(1)}`
    if (/^7\d{9}$/.test(digits) && !text.startsWith("+")) return `+7${digits}`
  }
  return text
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
    contact_name: readText(input.contact_name, "Контактное лицо", 160),
    phone: readPhone(input.phone),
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
  const rows = await db()`SELECT * FROM pm_tenants WHERE archived_at IS NULL`
  /* Порядок букв в базе зависит от её локали, поэтому сортируем здесь */
  return rows.map(tenantRow).sort((a, b) => a.name.localeCompare(b.name, "ru", { numeric: true }) || a.id - b.id)
}

/** Карточка вместе с офисами, которые арендатор занимает сейчас. */
export async function getTenant(id) {
  const tenantId = requireId(id, "арендатор")

  await ensureSchema()
  const sql = db()
  const [row] = await sql`SELECT * FROM pm_tenants WHERE id = ${tenantId} AND archived_at IS NULL`
  if (!row) throw new EstateError("Арендатор не найден", 404)
  return { ...tenantRow(row), offices: await loadTenantOffices(sql, tenantId) }
}

/** Возвращает номер нового арендатора. */
export async function createTenant(input) {
  const tenant = readTenant(input)

  await ensureSchema()
  const sql = db()
  try {
    const [row] = await sql`INSERT INTO pm_tenants ${sql(tenant)} RETURNING id`
    return Number(row.id)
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
