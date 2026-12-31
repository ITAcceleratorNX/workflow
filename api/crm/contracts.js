/**
 * Договоры аренды.
 *
 *   GET   ?id=                                                 - карточка договора
 *   POST  { tenant_id, number, starts_on, ends_on, unit_ids }  - создать
 *   PATCH { id, revision, number, starts_on, ends_on, unit_ids } - изменить
 *   POST  { action: "delete", id }                             - удалить вместе с документами
 *   POST  { action: "add_link", contract_id, url, name }       - добавить документ ссылкой
 *   POST  { action: "delete_document", id }                    - удалить документ
 *
 * PDF загружается через /api/crm/files?contract_id=.
 */

import { createContract, deleteContract, getContract, updateContract } from "../_lib/contracts.js"
import { attachLink, deleteDocument } from "../_lib/documents.js"
import { EstateError } from "../_lib/estate.js"
import { estateBody, mutateEstate, prepareEstate, sendEstate } from "../_lib/estateHttp.js"

const ACTIONS = new Map([
  [undefined, createContract],
  ["add_link", attachLink],
  ["delete_document", deleteDocument],
  ["delete", deleteContract],
])

export default async function handler(req, res) {
  if (!(await prepareEstate(req, res, ["GET", "POST", "PATCH"]))) return

  if (req.method === "GET") {
    return sendEstate(res, async () => ({ contract: await getContract(req.query?.id) }))
  }

  const body = estateBody(req, res)
  if (!body) return

  return sendEstate(res, async () => {
    const change = req.method === "PATCH" ? updateContract : ACTIONS.get(body.action)
    if (!change) throw new EstateError("Неизвестное действие")

    const { id } = await mutateEstate(body, async () => ({ id: await change(body) }))
    return change === deleteContract ? { ok: true } : { contract: await getContract(id) }
  })
}
