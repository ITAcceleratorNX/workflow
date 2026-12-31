/**
 * Арендаторы и их контактные лица.
 *
 *   GET                                                             - список или одна карточка (?id=)
 *   POST  { name, bin, email, comment, contact }                    - создать, contact необязателен
 *   PATCH { id, revision, name, bin, email, comment }               - изменить
 *   POST  { action: "add_contact", tenant_id, name, position, phone } - добавить контактное лицо
 *   POST  { action: "update_contact", id, revision, name, position, phone } - изменить контактное лицо
 *   POST  { action: "delete_contact", id }                          - удалить контактное лицо
 */

import { addContact, deleteContact, updateContact } from "../_lib/contacts.js"
import { EstateError } from "../_lib/estate.js"
import { estateBody, mutateEstate, prepareEstate, sendEstate } from "../_lib/estateHttp.js"
import { createTenant, getTenant, listTenants, updateTenant } from "../_lib/tenants.js"

const ACTIONS = new Map([
  [undefined, createTenant],
  ["add_contact", addContact],
  ["update_contact", updateContact],
  ["delete_contact", deleteContact],
])

export default async function handler(req, res) {
  if (!(await prepareEstate(req, res, ["GET", "POST", "PATCH"]))) return

  if (req.method === "GET") {
    return sendEstate(res, async () => {
      if (req.query?.id) return { tenant: await getTenant(req.query.id) }
      return { tenants: await listTenants() }
    })
  }

  const body = estateBody(req, res)
  if (!body) return

  return sendEstate(res, async () => {
    const change = req.method === "PATCH" ? updateTenant : ACTIONS.get(body.action)
    if (!change) throw new EstateError("Неизвестное действие")

    /* Ответ операции остаётся в pm_idempotency, поэтому личных данных в нём нет, только номер */
    const { id } = await mutateEstate(body, async () => ({ id: await change(body) }))
    return { tenant: await getTenant(id) }
  })
}
