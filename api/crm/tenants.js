/**
 * Арендаторы.
 *
 *   GET    - список или одна карточка (?id=)
 *   POST   - создать
 *   PATCH  - изменить
 */

import { createTenant, getTenant, listTenants, updateTenant } from "../_lib/tenants.js"
import { estateBody, mutateEstate, prepareEstate, sendEstate } from "../_lib/estateHttp.js"

export default async function handler(req, res) {
  if (!prepareEstate(req, res, ["GET", "POST", "PATCH"])) return

  if (req.method === "GET") {
    return sendEstate(res, async () => {
      if (req.query?.id) return { tenant: await getTenant(req.query.id) }
      return { tenants: await listTenants() }
    })
  }

  const body = estateBody(req, res)
  if (!body) return

  const save = req.method === "POST" ? createTenant : updateTenant

  return sendEstate(res, async () => {
    /* Ответ операции остаётся в pm_idempotency, поэтому личных данных в нём нет, только номер */
    const { id } = await mutateEstate(body, async () => ({ id: await save(body) }))
    return { tenant: await getTenant(id) }
  })
}
