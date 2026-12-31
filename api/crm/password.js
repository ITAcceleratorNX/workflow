/**
 * Свой пароль.
 *
 *   POST { current_password, password } - сменить; на других устройствах нужно войти заново
 */

import { requireSession, sessionHash } from "../_lib/auth.js"
import { estateBody, sendEstate } from "../_lib/estateHttp.js"
import { createAttemptLimiter, json, methodNotAllowed } from "../_lib/http.js"
import { changePassword } from "../_lib/users.js"

/* С чужого открытого компьютера текущий пароль подобрать нельзя */
const attempts = createAttemptLimiter({ windowMs: 5 * 60_000, max: 10 })

export default async function handler(req, res) {
  const user = await requireSession(req, res)
  if (!user) return
  if (req.method !== "POST") return methodNotAllowed(res, ["POST"])

  const body = estateBody(req, res)
  if (!body) return
  if (!attempts.take(user.id)) {
    return json(res, 429, { error: "Слишком много попыток. Попробуйте через несколько минут" })
  }

  return sendEstate(res, async () => {
    await changePassword(user, body, sessionHash(req))
    attempts.giveBack(user.id)
    return { ok: true }
  })
}
