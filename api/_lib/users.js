/** Сотрудники CRM: вход, пароли, список для администратора и ответственные по заявкам. */

import { db, ensureSchema } from "./db.js"
import { EstateError, readText, requireId } from "./estate.js"
import { renameInEvents } from "./leadEvents.js"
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
  const name = readText(String(value ?? "").replace(/\s+/g, " "), "Имя", 120)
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

function readRole(value) {
  if (value !== "admin" && value !== "staff") throw new EstateError("Выберите роль")
  return value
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

/** Записывает новый пароль и закрывает входы сотрудника, кроме keepTokenHash. */
async function storePassword(tx, id, password_hash, keepTokenHash = "") {
  const [row] = await tx`
    UPDATE crm_users SET password_hash = ${password_hash}, updated_at = now() WHERE id = ${id} RETURNING *
  `
  await tx`DELETE FROM crm_sessions WHERE user_id = ${id} AND token_hash <> ${keepTokenHash}`
  return userRow(row)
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
  await sql.begin((tx) => storePassword(tx, user.id, password_hash, keepTokenHash))
}

/** Новый пароль по логину, для команды на сервере. Возвращает null, если логина нет. */
export async function resetPassword(loginInput) {
  const password = generatePassword()
  const password_hash = await hashPassword(password)

  await ensureSchema()
  return db().begin(async (tx) => {
    const [row] = await tx`SELECT id FROM crm_users WHERE login = ${normalizeLogin(loginInput)}`
    return row ? { user: await storePassword(tx, row.id, password_hash), password } : null
  })
}

/* ------------------------------------------------------------------ */
/* Список сотрудников. Все изменения делает только администратор        */
/* ------------------------------------------------------------------ */

const staffRow = (row) => ({ ...userRow(row), disabled: Boolean(row.disabled_at) })

export async function listUsers() {
  await ensureSchema()
  const rows = await db()`SELECT * FROM crm_users ORDER BY disabled_at IS NOT NULL, lower(name)`
  return rows.map(staffRow)
}

/**
 * Права проверяются ещё раз под блокировкой: два администратора, которые
 * одновременно отключают друг друга, иначе оставили бы CRM без администратора.
 */
async function asAdmin(actor, work) {
  await ensureSchema()
  try {
    return await db().begin(async (tx) => {
      await tx`LOCK TABLE crm_users IN SHARE ROW EXCLUSIVE MODE`
      const [admin] = await tx`
        SELECT 1 FROM crm_users WHERE id = ${actor.id} AND role = 'admin' AND disabled_at IS NULL
      `
      if (!admin) throw new EstateError("Раздел доступен только администратору", 403)
      return work(tx)
    })
  } catch (error) {
    if (error?.code !== "23505") throw error
    throw new EstateError(
      error.constraint_name === "crm_users_name_idx"
        ? "Сотрудник с таким именем уже есть. Добавьте отчество или должность, чтобы их различать"
        : "Такой логин уже занят"
    )
  }
}

async function findUser(tx, id) {
  const [row] = await tx`SELECT * FROM crm_users WHERE id = ${id}`
  if (!row) throw new EstateError("Сотрудник не найден", 404)
  return row
}

/** Пароль придумывает CRM. Он уходит в ответ один раз, в базе остаётся только хеш. */
export async function createUser(actor, input) {
  const user = { name: readName(input.name), login: readLogin(input.login), role: readRole(input.role) }
  const password = generatePassword()
  const password_hash = await hashPassword(password)

  return asAdmin(actor, async (tx) => {
    const [row] = await tx`INSERT INTO crm_users ${tx({ ...user, password_hash })} RETURNING *`
    return { user: staffRow(row), password }
  })
}

export async function updateUser(actor, input) {
  const id = requireId(input.id, "сотрудник")
  const user = { name: readName(input.name), login: readLogin(input.login), role: readRole(input.role) }

  return asAdmin(actor, async (tx) => {
    const before = await findUser(tx, id)
    if (id === actor.id && user.role !== before.role) {
      throw new EstateError("Свою роль изменить нельзя, это делает другой администратор")
    }
    const [row] = await tx`UPDATE crm_users SET ${tx(user)}, updated_at = now() WHERE id = ${id} RETURNING *`
    /* В заявке ответственный записан именем: после правки имени она должна остаться за ним */
    if (row.name !== before.name) {
      await tx`UPDATE crm_leads SET manager = ${row.name} WHERE manager = ${before.name}`
      await renameInEvents(tx, before.name, row.name)
    }
    return staffRow(row)
  })
}

export async function setUserDisabled(actor, input, disabled) {
  const id = requireId(input.id, "сотрудник")
  if (id === actor.id) throw new EstateError("Себя отключить нельзя, это делает другой администратор")

  return asAdmin(actor, async (tx) => {
    await findUser(tx, id)
    const [row] = await tx`
      UPDATE crm_users
      SET disabled_at = ${disabled ? tx`COALESCE(disabled_at, now())` : null}, updated_at = now()
      WHERE id = ${id}
      RETURNING *
    `
    if (disabled) await tx`DELETE FROM crm_sessions WHERE user_id = ${id}`
    return staffRow(row)
  })
}

export async function issuePassword(actor, input) {
  const id = requireId(input.id, "сотрудник")
  if (id === actor.id) throw new EstateError("Свой пароль меняется в профиле: нажмите на своё имя в шапке")
  const password = generatePassword()
  const password_hash = await hashPassword(password)

  return asAdmin(actor, async (tx) => {
    const { id: userId } = await findUser(tx, id)
    return { user: await storePassword(tx, userId, password_hash), password }
  })
}

/* ------------------------------------------------------------------ */
/* Ответственные по заявкам                                             */
/* ------------------------------------------------------------------ */

/**
 * active - кого можно назначить. past - кто стоит в заявках, но среди
 * сотрудников его нет или он отключён: по нему можно только искать.
 */
export async function listManagers() {
  await ensureSchema()
  const rows = await db()`
    SELECT name, true AS active FROM crm_users WHERE disabled_at IS NULL
    UNION ALL
    SELECT DISTINCT l.manager, false FROM crm_leads l
    WHERE l.manager IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM crm_users u WHERE u.name = l.manager AND u.disabled_at IS NULL)
  `
  const names = (active) =>
    rows.filter((row) => row.active === active).map((row) => row.name).sort((a, b) => a.localeCompare(b, "ru"))
  return { active: names(true), past: names(false) }
}

export async function canBeManager(name) {
  await ensureSchema()
  const [row] = await db()`SELECT 1 FROM crm_users WHERE name = ${name} AND disabled_at IS NULL`
  return Boolean(row)
}
