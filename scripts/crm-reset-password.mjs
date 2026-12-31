/**
 * Новый пароль сотруднику CRM, если войти и сменить его в CRM уже некому.
 * Запуск на сервере в папке проекта: node scripts/crm-reset-password.mjs ЛОГИН
 *
 * Без логина показывает список сотрудников. Все открытые входы сотрудника закрываются.
 */

import "dotenv/config"
import { db, ensureSchema, isDatabaseConfigured } from "../api/_lib/db.js"
import { resetPassword } from "../api/_lib/users.js"

async function printUsers() {
  await ensureSchema()
  const users = await db()`SELECT name, login, role, disabled_at FROM crm_users ORDER BY disabled_at NULLS FIRST, login`
  if (!users.length) return console.log("Сотрудников ещё нет. Откройте /crm и создайте первого администратора.")

  console.log("Сотрудники CRM:")
  for (const { login, name, role, disabled_at } of users) {
    console.log(`  ${login} - ${name}${role === "admin" ? ", администратор" : ""}${disabled_at ? ", отключён" : ""}`)
  }
}

async function main() {
  if (!isDatabaseConfigured()) throw new Error("Не задан DATABASE_URL. Запускайте из папки проекта, где лежит .env")

  const login = process.argv[2]
  if (!login) {
    console.log("Укажите логин: node scripts/crm-reset-password.mjs ЛОГИН\n")
    return printUsers()
  }

  const result = await resetPassword(login)
  if (!result) {
    process.exitCode = 1
    console.log(`Логина «${login}» нет.\n`)
    return printUsers()
  }

  console.log(`${result.user.name}, логин ${result.user.login}`)
  console.log(`Новый пароль: ${result.password}`)
  console.log("После входа смените его: имя в правом верхнем углу CRM, «Сменить пароль».")
}

try {
  await main()
} catch (error) {
  process.exitCode = 1
  console.error(error.message)
} finally {
  if (isDatabaseConfigured()) await db().end()
}
