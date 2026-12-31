/** Пароли сотрудников: правила, хеш scrypt и общий пароль для первого входа. */

import crypto from "node:crypto"
import { promisify } from "node:util"
import { EstateError } from "./estate.js"

const scrypt = promisify(crypto.scrypt)

export const PASSWORD_MIN = 10
/* Предел нужен, чтобы огромной строкой нельзя было занять процессор */
const PASSWORD_MAX = 200

/* Около 0,2 с и 32 МБ на проверку: сотрудник не заметит, а перебор украденной базы дорог */
const COST = { N: 2 ** 15, r: 8, p: 3 }
const KEY_LENGTH = 32

const derive = (password, salt, { N, r, p }) =>
  /* NFKC: «й» с разных клавиатур и систем приходит разными символами */
  scrypt(password.normalize("NFKC"), salt, KEY_LENGTH, { N, r, p, maxmem: 256 * N * r })

/** Параметры лежат рядом с хешем: их можно усилить, не сбрасывая старые пароли. */
export async function hashPassword(password) {
  const salt = crypto.randomBytes(16)
  const key = await derive(password, salt, COST)
  return ["scrypt", COST.N, COST.r, COST.p, salt.toString("base64url"), key.toString("base64url")].join("$")
}

export async function verifyPassword(input, stored) {
  const password = String(input ?? "")
  if (!password || password.length > PASSWORD_MAX) return false

  const [, N, r, p, salt, key] = stored.split("$")
  const actual = await derive(password, Buffer.from(salt, "base64url"), { N: Number(N), r: Number(r), p: Number(p) })
  return crypto.timingSafeEqual(actual, Buffer.from(key, "base64url"))
}

const sha256 = (value) => crypto.createHash("sha256").update(value).digest()

/** Общий пароль из CRM_PASSWORD. Нужен один раз, чтобы создать первого администратора. */
export const isSharedPasswordSet = () => Boolean(process.env.CRM_PASSWORD)

export const matchesSharedPassword = (input) =>
  isSharedPasswordSet() && crypto.timingSafeEqual(sha256(String(input ?? "")), sha256(process.env.CRM_PASSWORD))

export function readNewPassword(value, login) {
  const password = String(value ?? "")
  if (password.length < PASSWORD_MIN) {
    throw new EstateError(`Пароль должен быть не короче ${PASSWORD_MIN} символов`)
  }
  if (password.length > PASSWORD_MAX) throw new EstateError(`Пароль: не больше ${PASSWORD_MAX} символов`)
  if (password.toLowerCase() === login) throw new EstateError("Пароль не должен совпадать с логином")
  if (matchesSharedPassword(password)) {
    throw new EstateError("Этот пароль был общим, его знают другие. Придумайте свой")
  }
  return password
}

/* Без похожих символов: пароль диктуют и переписывают */
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"

/** Случайный пароль вида xxxx-xxxx-xxxx-xxxx, который администратор передаёт сотруднику. */
export function generatePassword() {
  const chars = Array.from({ length: 16 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join("")
  return chars.match(/.{4}/g).join("-")
}
