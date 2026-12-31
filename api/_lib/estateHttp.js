/** Общий вход для функций управления арендой: сессия, база, ошибки. */

import { requireSession } from "./auth.js"
import { json, methodNotAllowed, readBody } from "./http.js"
import { EstateError, withIdempotency } from "./estate.js"

/** Возвращает вошедшего сотрудника или null, если ответ уже отправлен. Вызывать с await. */
export async function prepareEstate(req, res, methods) {
  const user = await requireSession(req, res)
  if (!user) return null
  if (!methods.includes(req.method)) {
    methodNotAllowed(res, methods)
    return null
  }
  return user
}

export function estateBody(req, res) {
  const body = readBody(req)
  if (!body || typeof body !== "object") {
    json(res, 400, { error: "Некорректный запрос" })
    return null
  }
  return body
}

export function sendEstateError(res, error) {
  if (error instanceof EstateError) {
    return json(res, error.status, { error: error.message, ...error.extra })
  }
  console.error("Ошибка CRM аренды", error)
  return json(res, 500, { error: "Не удалось выполнить операцию" })
}

export async function sendEstate(res, work) {
  try {
    const payload = await work()
    return json(res, 200, payload)
  } catch (error) {
    return sendEstateError(res, error)
  }
}

export const mutateEstate = (body, work) => withIdempotency(body?.idempotency_key, work)
