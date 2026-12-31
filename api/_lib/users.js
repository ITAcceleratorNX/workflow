/** Сотрудники CRM: первый администратор, вход, смена и сброс пароля. */

import { db, ensureSchema } from "./db.js"
import { EstateError, readText } from "./estate.js"
import {
  generatePassword,
  hashPassword,
  isSharedPasswordSet,
  matchesSharedPassword,
  readNewPassword,
  verifyPassword,
} from "./passwords.js"

export const userRow = (row) => ({ id: Number(row.id), name: row.name, login: row.login, role: row.role })

const normalizeLogin = (value) => String(value ?? "").trim().toLowerCase()

function readName(value) {
  const name = readText(value, "Имя", 120)
  if (!name) throw new EstateError("Укажите имя и фамилию")
  return name
}

function readLogin(value) {
  const login = normalizeLogin(value)
  /* Только латиница: кириллическую «а» в логине на глаз не отличить */
  if (!/^[a-z0-9][a-z0-9._@+-]{2,79}$/.test(login)) {
    throw new EstateError("Логин: от 3 символов, латинские буквы и цифры. Подойдёт и рабочий email")
  }
  return login
}

/** Сотрудников ещё нет, CRM ждёт первого администратора. */
export async function needsSetup() {
  await ensureSchema()
  const [row] = await db()`SELECT 1 FROM crm_users LIMIT 1`
  return !row
}

/** Создаёт первого администратора по общему паролю. Работает, только пока сотрудников нет. */
export async function createFirstAdmin(input) {
  if (!isSharedPasswordSet()) throw new EstateError("CRM не настроена: не задан CRM_PASSWORD", 503)
  if (!matchesSharedPassword(input.shared_password)) throw new EstateError("Неверный общий пароль", 401)

  const user = { name: readName(input.name), login: readLogin(input.login), role: "admin" }
  const password_hash = await hashPassword(readNewPassword(input.password, user.login))

  await ensureSchema()
  return db().begin(async (tx) => {
    /* Двое откроют форму одновременно, администратором станет один */
    await tx`LOCK TABLE crm_users IN SHARE ROW EXCLUSIVE MODE`
    const [existing] = await tx`SELECT 1 FROM crm_users LIMIT 1`
    if (existing) throw new EstateError("Администратор уже создан. Войдите со своим логином", 409)

    const [row] = await tx`INSERT INTO crm_users ${tx({ ...user, password_hash })} RETURNING *`
    return userRow(row)
  })
}

let decoyHash = null

/** Возвращает сотрудника или null, если логин или пароль не подошли. */
export async function authenticate(loginInput, password) {
  await ensureSchema()
  const [row] = await db()`
    SELECT * FROM crm_users WHERE login = ${normalizeLogin(loginInput)} AND disabled_at IS NULL
  `
  /* Для незнакомого логина считаем такой же хеш: иначе быстрый отказ выдаёт, каких логинов нет */
  decoyHash ??= hashPassword(generatePassword())
  const matches = await verifyPassword(password, row?.password_hash ?? (await decoyHash))
  return row && matches ? userRow(row) : null
}

/** Меняет свой пароль. keepTokenHash - текущий вход, остальные входы сотрудника закрываются. */
export async function changePassword(user, input, keepTokenHash) {
  const sql = db()
  const [row] = await sql`SELECT password_hash FROM crm_users WHERE id = ${user.id}`
  /* Не 401: этот ответ означает «сессия закончилась» и выбросил бы сотрудника из CRM */
  if (!(await verifyPassword(input.current_password, row.password_hash))) {
    throw new EstateError("Текущий пароль не подходит", 403)
  }

  const password = readNewPassword(input.password, user.login)
  if (await verifyPassword(password, row.password_hash)) {
    throw new EstateError("Новый пароль совпадает с текущим. Придумайте другой")
  }

  const password_hash = await hashPassword(password)
  await sql.begin(async (tx) => {
    await tx`UPDATE crm_users SET password_hash = ${password_hash}, updated_at = now() WHERE id = ${user.id}`
    await tx`DELETE FROM crm_sessions WHERE user_id = ${user.id} AND token_hash <> ${keepTokenHash}`
  })
}

/** Выдаёт случайный пароль и закрывает все входы сотрудника. Возвращает null, если логина нет. */
export async function resetPassword(loginInput) {
  const password = generatePassword()
  const password_hash = await hashPassword(password)

  await ensureSchema()
  return db().begin(async (tx) => {
    const [row] = await tx`
      UPDATE crm_users SET password_hash = ${password_hash}, updated_at = now()
      WHERE login = ${normalizeLogin(loginInput)}
      RETURNING *
    `
    if (!row) return null
    await tx`DELETE FROM crm_sessions WHERE user_id = ${row.id}`
    return { user: userRow(row), password }
  })
}
