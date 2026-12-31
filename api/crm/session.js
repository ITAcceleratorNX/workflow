/**
 * Вход в CRM.
 *
 *   GET                                                              - кто вошёл; setup: true, если сотрудников ещё нет
 *   POST   { login, password }                                       - вход
 *   POST   { action: "setup", shared_password, name, login, password } - первый администратор
 *   DELETE                                                           - выход
 */

import { currentUser, endSession, startSession } from "../_lib/auth.js"
import { isDatabaseConfigured } from "../_lib/db.js"
import { EstateError } from "../_lib/estate.js"
import { estateBody, sendEstate } from "../_lib/estateHttp.js"
import { clientIp, createAttemptLimiter, json, methodNotAllowed } from "../_lib/http.js"
import { authenticate, createFirstAdmin, needsSetup } from "../_lib/users.js"

const WINDOW_MS = 5 * 60_000
/* Офис выходит в интернет с одного адреса, поэтому считаются только неудачи */
const byIp = createAttemptLimiter({ windowMs: WINDOW_MS, max: 20 })
/* Подбор пароля к одному логину с разных адресов */
const byLogin = createAttemptLimiter({ windowMs: WINDOW_MS, max: 50 })

async function signIn(body) {
  const user = await authenticate(body.login, body.password)
  if (!user) throw new EstateError("Неверный логин или пароль", 401)
  return user
}

export default async function handler(req, res) {
  if (!isDatabaseConfigured()) {
    return json(res, 503, { error: "CRM не настроена: не задан DATABASE_URL" })
  }

  if (req.method === "GET") {
    return sendEstate(res, async () => {
      const user = await currentUser(req)
      return user ? { user, setup: false } : { user: null, setup: await needsSetup() }
    })
  }

  if (req.method === "DELETE") {
    return sendEstate(res, async () => {
      await endSession(req, res)
      return { ok: true }
    })
  }

  if (req.method !== "POST") return methodNotAllowed(res, ["GET", "POST", "DELETE"])

  const body = estateBody(req, res)
  if (!body) return

  const ip = clientIp(req)
  const login = String(body.login ?? "").trim().toLowerCase().slice(0, 80)
  if (!byIp.take(ip) || !byLogin.take(login)) {
    return json(res, 429, { error: "Слишком много попыток входа. Попробуйте через несколько минут" })
  }

  return sendEstate(res, async () => {
    const user = body.action === "setup" ? await createFirstAdmin(body) : await signIn(body)
    byIp.giveBack(ip)
    byLogin.giveBack(login)
    await startSession(req, res, user)
    return { user }
  })
}
