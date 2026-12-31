/**
 * Приёмочные сценарии арендаторов.
 * Запуск: CRM_BASE_URL=... CRM_PASSWORD=... node scripts/tenants-acceptance.mjs
 *
 * Создаёт тестовых арендаторов, поэтому запускать только на тестовой базе.
 */

import crypto from "node:crypto"

const base = process.env.CRM_BASE_URL || "http://localhost:5173"
const password = process.env.CRM_PASSWORD || "crm-test"
const URL_TENANTS = "/api/crm/tenants"

let failed = 0
let cookie = ""

function record(name, ok, detail = "") {
  if (!ok) failed += 1
  console.log(`${ok ? "OK" : "FAIL"}  ${name}${detail ? ` - ${detail}` : ""}`)
}

async function api(path, { method = "GET", body, auth = true, key = crypto.randomUUID() } = {}) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(auth ? { cookie } : {}) },
    body: body ? JSON.stringify({ ...body, idempotency_key: key }) : undefined,
  })
  return { status: response.status, data: await response.json().catch(() => null), response }
}

const create = (body, options) => api(URL_TENANTS, { method: "POST", body, ...options })
const update = (body) => api(URL_TENANTS, { method: "PATCH", body })
const randomBin = () => String(crypto.randomInt(1e11, 1e12))

async function rejected(name, body, expected = 400) {
  const { status, data } = await create(body)
  record(name, status === expected && Boolean(data?.error), data?.error ?? `status ${status}`)
}

async function main() {
  const guest = await api(URL_TENANTS, { auth: false })
  const guestCreate = await create({ name: "Гость" }, { auth: false })
  record("Без входа список и создание закрыты", guest.status === 401 && guestCreate.status === 401)

  const login = await api("/api/crm/session", { method: "POST", body: { password }, auth: false })
  cookie = login.response.headers.get("set-cookie")?.split(";")[0] ?? ""
  if (!cookie) throw new Error(`Нет сессии: ${login.status}`)

  const bin = randomBin()
  const mark = bin.slice(-6)
  const full = {
    name: `  ТОО «Проверка ${mark}»  `,
    bin: `${bin.slice(0, 6)} ${bin.slice(6)}`,
    contact_name: "Асель Тестова",
    phone: "8 (701) 000-00-01",
    email: "test@example.com",
    comment: "Первая строка\nВторая строка",
  }
  const key = crypto.randomUUID()
  const created = await create(full, { key })
  const tenant = created.data?.tenant
  record("Арендатор создаётся со всеми полями", created.status === 200 && tenant?.id > 0, created.data?.error)
  record(
    "Пробелы убраны, БИН и телефон приведены к одному виду",
    tenant.name === full.name.trim() && tenant.bin === bin && tenant.phone === "+77010000001"
  )
  record("Комментарий сохраняет переносы строк", tenant.comment === full.comment)

  const repeat = await create(full, { key })
  record("Повтор той же отправки не создаёт второго", repeat.data?.tenant?.id === tenant.id)

  const read = await api(`${URL_TENANTS}?id=${tenant.id}`)
  record("Карточка читается по номеру", JSON.stringify(read.data?.tenant) === JSON.stringify(tenant))

  const person = await create({ name: `Андрей ${mark}` })
  const empty = person.data?.tenant
  record(
    "Достаточно одного имени, остальное пустое",
    person.status === 200 && [empty.bin, empty.contact_name, empty.phone, empty.email, empty.comment].every((v) => v === null)
  )
  const second = await create({ name: `Борис ${mark}`, bin: "", phone: "+44 20 7946 0958 вн. 12" })
  record(
    "Пустой БИН не считается повтором, зарубежный номер не меняется",
    second.status === 200 && second.data.tenant.phone === "+44 20 7946 0958 вн. 12",
    second.data?.error
  )

  const list = (await api(URL_TENANTS)).data?.tenants ?? []
  const mine = list.filter((item) => item.name.includes(mark)).map((item) => item.name)
  record(
    "В списке все трое, по алфавиту",
    mine.join("|") === [`Андрей ${mark}`, `Борис ${mark}`, full.name.trim()].join("|"),
    mine.join(", ")
  )

  await rejected("Без названия не сохраняется", { name: "   " })
  await rejected("БИН не из 12 цифр отклонён", { name: "Тест", bin: "12345" })
  await rejected("БИН с буквами отклонён", { name: "Тест", bin: "12345678901a" })
  await rejected("Неверный email отклонён", { name: "Тест", email: "test@" })
  await rejected("Телефон без номера отклонён", { name: "Тест", phone: "нет" })
  await rejected("Слишком длинный комментарий не обрезается молча", { name: "Тест", comment: "а".repeat(2001) })

  const duplicate = await create({ name: "Другой", bin })
  record(
    "Повтор БИН отклонён с названием арендатора",
    duplicate.status === 400 && duplicate.data?.error?.includes(full.name.trim()),
    duplicate.data?.error
  )

  const sameBin = randomBin()
  const race = await Promise.all([create({ name: "Вкладка 1", bin: sameBin }), create({ name: "Вкладка 2", bin: sameBin })])
  record("Две вкладки с одним БИН: создан один", race.map((item) => item.status).sort().join("/") === "200/400")

  const changed = await update({ ...tenant, name: `${tenant.name} 2`, phone: "", revision: tenant.revision })
  record(
    "Правка сохраняется, очищенное поле становится пустым",
    changed.data?.tenant?.name === `${tenant.name} 2` && changed.data.tenant.phone === null && changed.data.tenant.bin === bin,
    changed.data?.error
  )

  const stale = await update({ ...tenant, name: "Старая вкладка" })
  const afterStale = (await api(`${URL_TENANTS}?id=${tenant.id}`)).data?.tenant
  record(
    "Правка из устаревшей вкладки не затирает новую",
    stale.status === 409 && afterStale.name === `${tenant.name} 2`,
    stale.data?.error
  )

  const takeBin = await update({ ...empty, bin })
  record("Чужой БИН нельзя вписать при правке", takeBin.status === 400, takeBin.data?.error)

  const missing = await api(`${URL_TENANTS}?id=999999999`)
  const missingUpdate = await update({ id: 999999999, revision: 1, name: "Нет" })
  const wrongId = await api(`${URL_TENANTS}?id=abc`)
  record(
    "Несуществующий арендатор: понятный ответ",
    missing.status === 404 && missingUpdate.status === 404 && wrongId.status === 400,
    missing.data?.error
  )

  if (failed > 0) process.exitCode = 1
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
