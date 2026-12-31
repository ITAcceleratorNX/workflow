/**
 * Сессии CRM. У каждого сотрудника свой логин и пароль.
 *
 * В cookie лежит случайный токен, в базе - его хеш и сотрудник. Поэтому выход,
 * смена пароля и отключение сотрудника закрывают доступ сразу, а не через неделю.
 */

import crypto from "node:crypto"
import { db, ensureSchema, isDatabaseConfigured } from "./db.js"
import { json } from "./http.js"
import { userRow } from "./users.js"

const COOKIE_NAME = "crm_session"
const SESSION_SECONDS = 7 * 24 * 60 * 60

const hashOf = (token) => crypto.createHash("sha256").update(token).digest("hex")

function readCookie(req, name) {
  const header = req.headers.cookie
  if (!header) return ""

  for (const part of header.split(";")) {
    const entry = part.trim()
    const separator = entry.indexOf("=")
    if (separator !== -1 && entry.slice(0, separator) === name) return entry.slice(separator + 1)
  }
  return ""
}

/** Хеш токена текущего входа. */
export const sessionHash = (req) => hashOf(readCookie(req, COOKIE_NAME))

/* На Vercel всё идёт по HTTPS; локально под http флаг Secure отбросил бы cookie. */
const isSecure = (req) =>
  req.headers["x-forwarded-proto"] === "https" || process.env.NODE_ENV === "production"

function setCookie(req, res, value, maxAgeSeconds) {
  const parts = [`${COOKIE_NAME}=${value}`, "Path=/", "HttpOnly", "SameSite=Lax", `Max-Age=${maxAgeSeconds}`]
  if (isSecure(req)) parts.push("Secure")
  res.setHeader("Set-Cookie", parts.join("; "))
}

export async function startSession(req, res, user) {
  const token = crypto.randomBytes(32).toString("base64url")
  const expiresAt = new Date(Date.now() + SESSION_SECONDS * 1000)

  const sql = db()
  await sql`DELETE FROM crm_sessions WHERE expires_at < now()`
  await sql`INSERT INTO crm_sessions ${sql({ token_hash: hashOf(token), user_id: user.id, expires_at: expiresAt })}`
  setCookie(req, res, token, SESSION_SECONDS)
}

export async function endSession(req, res) {
  setCookie(req, res, "", 0)
  await ensureSchema()
  await db()`DELETE FROM crm_sessions WHERE token_hash = ${sessionHash(req)}`
}

/** Сотрудник текущей сессии или null. */
export async function currentUser(req) {
  if (!readCookie(req, COOKIE_NAME)) return null

  await ensureSchema()
  const [row] = await db()`
    SELECT u.*
    FROM crm_sessions s
    JOIN crm_users u ON u.id = s.user_id
    WHERE s.token_hash = ${sessionHash(req)} AND s.expires_at > now() AND u.disabled_at IS NULL
  `
  return row ? userRow(row) : null
}

/**
 * Пропускает дальше только со свежей сессией и возвращает сотрудника. Иначе
 * отвечает сама и возвращает null. Без await проверка пропустит всех.
 */
export async function requireSession(req, res) {
  if (!isDatabaseConfigured()) {
    json(res, 503, { error: "CRM не настроена: не задан DATABASE_URL" })
    return null
  }

  try {
    const user = await currentUser(req)
    if (!user) json(res, 401, { error: "Требуется вход" })
    return user
  } catch (error) {
    console.error("Ошибка проверки входа в CRM", error)
    json(res, 500, { error: "Не удалось проверить вход. Попробуйте ещё раз" })
    return null
  }
}
