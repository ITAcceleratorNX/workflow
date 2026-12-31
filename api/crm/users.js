/**
 * Сотрудники CRM. Раздел доступен только администратору.
 *
 *   GET                                       - список, отключённые в конце
 *   POST  { name, login, role }               - добавить; пароль приходит в ответе один раз
 *   POST  { action: "reset_password", id }    - выдать новый пароль, все входы закрываются
 *   POST  { action: "disable" | "enable", id } - закрыть или вернуть доступ
 *   PATCH { id, name, login, role }           - изменить
 *
 * Без idempotency_key: ответ с паролем не должен остаться в pm_idempotency.
 */

import { estateBody, prepareEstate, sendEstate } from "../_lib/estateHttp.js"
import { EstateError } from "../_lib/estate.js"
import { json } from "../_lib/http.js"
import { createUser, issuePassword, listUsers, setUserDisabled, updateUser } from "../_lib/users.js"

async function act(admin, body) {
  switch (body.action) {
    case undefined:
      return createUser(admin, body)
    case "reset_password":
      return issuePassword(admin, body)
    case "disable":
    case "enable":
      return { user: await setUserDisabled(admin, body, body.action === "disable") }
    default:
      throw new EstateError("Неизвестное действие")
  }
}

export default async function handler(req, res) {
  const admin = await prepareEstate(req, res, ["GET", "POST", "PATCH"])
  if (!admin) return
  if (admin.role !== "admin") return json(res, 403, { error: "Раздел доступен только администратору" })

  if (req.method === "GET") return sendEstate(res, async () => ({ users: await listUsers() }))

  const body = estateBody(req, res)
  if (!body) return
  if (req.method === "PATCH") return sendEstate(res, async () => ({ user: await updateUser(admin, body) }))
  return sendEstate(res, () => act(admin, body))
}
