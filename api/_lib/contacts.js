/** Контактные лица арендатора: чтение вместе с карточкой, добавление, правка, удаление. */

import { db, ensureSchema } from "./db.js"
import { EstateError, readText, requireId } from "./estate.js"

/** Казахстанский номер храним как +7XXXXXXXXXX, как в заявках. Остальные - как ввели. */
function readPhone(value) {
  const text = readText(value, "Телефон", 40)
  if (!text) throw new EstateError("Укажите телефон контактного лица")

  const digits = text.replace(/\D/g, "")
  if (digits.length < 5) throw new EstateError("Проверьте номер телефона")
  if (/^[+\d\s()-]+$/.test(text)) {
    if (/^[78]\d{10}$/.test(digits)) return `+7${digits.slice(1)}`
    if (/^7\d{9}$/.test(digits) && !text.startsWith("+")) return `+7${digits}`
  }
  return text
}

export function readContact(input) {
  const name = readText(input.name, "Имя", 160)
  if (!name) throw new EstateError("Укажите имя контактного лица")

  return { name, position: readText(input.position, "Должность", 160), phone: readPhone(input.phone) }
}

/** Колонка contacts для запроса к pm_tenants с псевдонимом t. */
export const contactsColumn = (sql) => sql`(
  SELECT COALESCE(
    json_agg(
      json_build_object('id', c.id, 'name', c.name, 'position', c.position, 'phone', c.phone, 'revision', c.revision)
      ORDER BY c.id
    ),
    '[]'
  )
  FROM pm_tenant_contacts c
  WHERE c.tenant_id = t.id
) AS contacts`

/* Каждая функция ниже возвращает номер арендатора: в ответ уходит его карточка */

export async function addContact(input) {
  const tenantId = requireId(input.tenant_id, "арендатор")
  const contact = readContact(input)

  await ensureSchema()
  const sql = db()
  const [tenant] = await sql`SELECT id FROM pm_tenants WHERE id = ${tenantId} AND archived_at IS NULL`
  if (!tenant) throw new EstateError("Арендатор не найден", 404)
  await sql`INSERT INTO pm_tenant_contacts ${sql({ tenant_id: tenantId, ...contact })}`
  return tenantId
}

export async function updateContact(input) {
  const id = requireId(input.id, "контакт")
  const revision = requireId(input.revision, "номер версии контакта")
  const contact = readContact(input)

  await ensureSchema()
  const sql = db()
  const [row] = await sql`
    UPDATE pm_tenant_contacts
    SET ${sql(contact)}, revision = revision + 1, updated_at = now()
    WHERE id = ${id} AND revision = ${revision}
    RETURNING tenant_id
  `
  if (row) return Number(row.tenant_id)

  const [current] = await sql`SELECT id FROM pm_tenant_contacts WHERE id = ${id}`
  if (!current) throw new EstateError("Этот контакт уже удалён", 404)
  throw new EstateError("Контакт изменили в другой вкладке. Закройте форму, проверьте данные и повторите", 409)
}

export async function deleteContact(input) {
  const id = requireId(input.id, "контакт")

  await ensureSchema()
  const [row] = await db()`DELETE FROM pm_tenant_contacts WHERE id = ${id} RETURNING tenant_id`
  if (!row) throw new EstateError("Этот контакт уже удалён", 404)
  return Number(row.tenant_id)
}
