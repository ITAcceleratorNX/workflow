/**
 * Приёмочные сценарии входа: первый администратор, личный вход, смена и сброс пароля.
 * Запуск: DATABASE_URL=... CRM_BASE_URL=... CRM_PASSWORD=... node scripts/auth-acceptance.mjs
 *
 * Нужна ПУСТАЯ тестовая база: сценарий начинается с создания первого администратора.
 * DATABASE_URL - та же база, что у сервера: через неё проверяются сброс и отключение.
 */

import { execFile } from "node:child_process"
import { promisify } from "node:util"
import { db } from "../api/_lib/db.js"

const run = promisify(execFile)
const base = process.env.CRM_BASE_URL || "http://localhost:5173"
const shared = process.env.CRM_PASSWORD || "crm-test"

let failed = 0
/* Свой адрес у каждой группы: иначе лимит попыток смешает сценарии */
let ip = "10.0.0.1"

function record(name, ok, detail = "") {
  if (!ok) failed += 1
  console.log(`${ok ? "OK" : "FAIL"}  ${name}${ok || !detail ? "" : ` - ${detail}`}`)
}

async function api(path, { method = "GET", body, cookie = "" } = {}) {
  const response = await fetch(`${base}/api/crm/${path}`, {
    method,
    headers: { "Content-Type": "application/json", "X-Forwarded-For": ip, cookie },
    body: body ? JSON.stringify(body) : undefined,
  })
  const header = response.headers.get("set-cookie") ?? ""
  return { status: response.status, data: await response.json().catch(() => null), cookie: header.split(";")[0], header }
}

const signIn = (login, password) => api("session", { method: "POST", body: { login, password } })
const setup = (fields) =>
  api("session", {
    method: "POST",
    body: { action: "setup", shared_password: shared, name: "Анна Админ", login: "anna", password: "first-pass-2027", ...fields },
  })
const change = (cookie, current_password, password) =>
  api("password", { method: "POST", cookie, body: { current_password, password } })
const allowed = async (cookie) => (await api("leads", { cookie })).status === 200

async function firstAdmin() {
  const before = await api("session")
  if (!before.data?.setup) throw new Error("Нужна пустая тестовая база: в этой уже есть сотрудники")
  record("Пустая CRM просит создать администратора", before.data.user === null)

  record("Общий пароль сам по себе больше не пускает", (await signIn("", shared)).status === 401)
  record("Без верного общего пароля не создать", (await setup({ shared_password: "wrong" })).status === 401)

  ip = "10.0.0.2"
  const bad = await Promise.all([
    setup({ name: "  " }),
    setup({ login: "анна" }),
    setup({ login: "ab" }),
    setup({ password: "short" }),
    setup({ login: "longlogin1", password: "LongLogin1" }),
    setup({ password: "x".repeat(201) }),
  ])
  record("Пустое имя, плохой логин и слабый пароль отклонены", bad.every((item) => item.status === 400), bad.map((item) => item.status).join())
  if (shared.length >= 10) record("Общий пароль нельзя взять личным", (await setup({ password: shared })).status === 400)

  ip = "10.0.0.3"
  const race = await Promise.all([setup({ login: "Anna" }), setup({ login: "boris", name: "Борис" })])
  const winner = race.find((item) => item.status === 200)
  record("Из двух одновременных заявок проходит одна", race.map((item) => item.status).sort().join() === "200,409", race.map((item) => item.status).join())
  record("Созданный администратор сразу вошёл", winner?.data.user.role === "admin" && (await allowed(winner.cookie)))
  record("Второй раз создать нельзя", (await setup({ login: "clara" })).status === 409)
  record("Хеш пароля не уходит в браузер", !JSON.stringify(winner.data).includes("scrypt"))
  record("Cookie закрыта от скриптов страницы", /HttpOnly/i.test(winner.header) && /SameSite=Lax/i.test(winner.header))
  return winner
}

async function personalLogin({ login }) {
  ip = "10.0.1.1"
  const good = await signIn(`  ${login.toUpperCase()} `, "first-pass-2027")
  record("Логин не зависит от регистра и пробелов", good.status === 200 && good.data.user.login === login)

  const wrong = await signIn(login, "wrong-password")
  const unknown = await signIn("nobody", "wrong-password")
  record("Неверный логин и пароль отвечают одинаково", wrong.status === 401 && unknown.status === 401 && wrong.data.error === unknown.data.error)

  const guests = await Promise.all(
    ["leads", "export", "buildings", "floors", "blocks", "units", "tenants", "contracts?id=1", "files?id=1", "leases", "password"].map(
      async (path) => [path, (await api(path)).status]
    )
  )
  record("Без входа закрыты все разделы", guests.every(([, status]) => status === 401), JSON.stringify(guests))
  record("Поддельная cookie не пускает", !(await allowed("crm_session=9999999999999.abcdef")))

  record("Вход виден в сессии", (await api("session", { cookie: good.cookie })).data.user?.login === login)
  await api("session", { method: "DELETE", cookie: good.cookie })
  record("После выхода старая cookie не действует", !(await allowed(good.cookie)))
}

async function ownPassword({ login }) {
  ip = "10.0.2.1"
  const here = await signIn(login, "first-pass-2027")
  const phone = await signIn(login, "first-pass-2027")

  const wrong = await change(here.cookie, "wrong-password", "second-pass-2027")
  record("Без верного текущего пароля не сменить", wrong.status === 403)
  record("Короткий и прежний пароль отклонены",
    (await change(here.cookie, "first-pass-2027", "short")).status === 400 &&
      (await change(here.cookie, "first-pass-2027", "first-pass-2027")).status === 400)

  record("Пароль меняется", (await change(here.cookie, "first-pass-2027", "second-pass-2027")).status === 200)
  record("Текущий вход остаётся, другое устройство вышло", (await allowed(here.cookie)) && !(await allowed(phone.cookie)))
  record("Старый пароль не пускает, новый пускает",
    (await signIn(login, "first-pass-2027")).status === 401 && (await signIn(login, "second-pass-2027")).status === 200)

  const guesses = []
  for (let i = 0; i < 11; i += 1) guesses.push((await change(here.cookie, `guess-${i}`, "third-pass-2027")).status)
  record("Подбор текущего пароля останавливается", guesses[0] === 403 && guesses.at(-1) === 429, guesses.join())
}

async function resetAndDisable({ login }) {
  ip = "10.0.3.1"
  const before = await signIn(login, "second-pass-2027")
  const { stdout } = await run(process.execPath, ["scripts/crm-reset-password.mjs", login.toUpperCase()], { env: process.env })
  const password = /Новый пароль: (\S+)/.exec(stdout)?.[1]
  record("Команда на сервере выдаёт новый пароль", /^[a-z2-9]{4}(-[a-z2-9]{4}){3}$/.test(password ?? ""), stdout)
  record("Сброс закрывает прежние входы", !(await allowed(before.cookie)))
  const after = await signIn(login, password)
  record("Новый пароль пускает, прежний нет", after.status === 200 && (await signIn(login, "second-pass-2027")).status === 401)

  const missing = await run(process.execPath, ["scripts/crm-reset-password.mjs", "nobody"], { env: process.env }).catch((error) => error)
  record("Неизвестный логин: ошибка и список сотрудников", missing.code === 1 && missing.stdout.includes(login))

  const sql = db()
  await sql`UPDATE crm_users SET disabled_at = now() WHERE login = ${login}`
  record("Отключённый сотрудник теряет доступ сразу", !(await allowed(after.cookie)))
  record("Отключённый сотрудник не может войти", (await signIn(login, password)).status === 401)
  record("Отключение не открывает создание администратора заново", (await api("session")).data.setup === false)
  await sql`UPDATE crm_users SET disabled_at = NULL WHERE login = ${login}`

  const [stored] = await sql`SELECT token_hash FROM crm_sessions LIMIT 1`
  record("В базе нет самого токена", !stored || !after.cookie.includes(stored.token_hash))
  await sql`UPDATE crm_sessions SET expires_at = now() - interval '1 minute'`
  record("Через неделю нужен новый вход", !(await allowed(after.cookie)))
}

async function bruteForce({ login }) {
  ip = "10.0.4.1"
  const burst = await Promise.all(Array.from({ length: 40 }, (_, i) => signIn(`guess${i}`, "wrong-password")))
  const checked = burst.filter((item) => item.status === 401).length
  record("40 попыток разом: проверено не больше 20", checked <= 20 && burst.some((item) => item.status === 429), `${checked}`)

  ip = "10.0.4.2"
  record("Соседний адрес при этом входит", (await signIn(login, "wrong-password")).status === 401)
}

try {
  const { user } = (await firstAdmin()).data
  await personalLogin(user)
  await ownPassword(user)
  await resetAndDisable(user)
  await bruteForce(user)
} catch (error) {
  failed += 1
  console.error("FAIL ", error)
} finally {
  await db().end()
}
console.log(failed ? `\nПровалено: ${failed}` : "\nВсе сценарии прошли")
process.exitCode = failed ? 1 : 0
