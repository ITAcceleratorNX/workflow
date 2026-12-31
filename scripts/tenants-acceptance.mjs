/**
 * Приёмочные сценарии арендаторов и их контактных лиц.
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
const contactAction = (action, body, options) =>
  api(URL_TENANTS, { method: "POST", body: { action: `${action}_contact`, ...body }, ...options })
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
    email: "test@example.com",
    comment: "Первая строка\nВторая строка",
    contact: { name: " Асель Тестова ", position: "Директор", phone: "8 (701) 000-00-01" },
  }
  const key = crypto.randomUUID()
  const created = await create(full, { key })
  const tenant = created.data?.tenant
  record("Арендатор создаётся со всеми полями и первым контактом", created.status === 200 && tenant?.id > 0, created.data?.error)
  record(
    "Пробелы убраны, БИН и телефон приведены к одному виду",
    tenant.name === full.name.trim() &&
      tenant.bin === bin &&
      tenant.contacts.length === 1 &&
      tenant.contacts[0].name === "Асель Тестова" &&
      tenant.contacts[0].position === "Директор" &&
      tenant.contacts[0].phone === "+77010000001"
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
    person.status === 200 && [empty.bin, empty.email, empty.comment].every((v) => v === null) && empty.contacts.length === 0
  )
  const second = await create({ name: `Борис ${mark}`, bin: "" })
  record("Пустой БИН не считается повтором", second.status === 200, second.data?.error)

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

  const changed = await update({ ...tenant, name: `${tenant.name} 2`, email: "", revision: tenant.revision })
  record(
    "Правка сохраняется, очищенное поле становится пустым",
    changed.data?.tenant?.name === `${tenant.name} 2` && changed.data.tenant.email === null && changed.data.tenant.bin === bin,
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

  await contacts({ first: tenant, second: second.data.tenant, mark })

  if (failed > 0) process.exitCode = 1
}

async function contacts({ first, second, mark }) {
  const readContacts = async (id) => (await api(`${URL_TENANTS}?id=${id}`)).data.tenant.contacts
  const namesOf = (list) => list.map((item) => item.name).join("|")

  const guest = await contactAction("add", { tenant_id: first.id, name: "Гость", phone: "+77010000009" }, { auth: false })
  record("Контакты: без входа добавить нельзя", guest.status === 401)

  const half = `Половина ${mark}`
  const noPhone = await create({ name: half, contact: { name: "Без телефона", position: "", phone: "" } })
  const noName = await create({ name: half, contact: { name: "", position: "Директор", phone: "" } })
  const leftovers = (await api(URL_TENANTS)).data.tenants.filter((item) => item.name === half)
  record(
    "Контакты: неполный контакт не создаёт арендатора",
    noPhone.status === 400 && noName.status === 400 && leftovers.length === 0,
    `${noPhone.data?.error}; ${noName.data?.error}`
  )

  const key = crypto.randomUUID()
  const accountant = { tenant_id: first.id, name: "Борис Бухгалтеров", position: "Бухгалтер", phone: "7010000002" }
  await contactAction("add", accountant, { key })
  await contactAction("add", accountant, { key })
  const third = await contactAction("add", {
    tenant_id: first.id,
    name: "Ввод Без Должности",
    position: "  ",
    phone: "+44 20 7946 0958 вн. 12",
  })
  const three = third.data.tenant.contacts
  record(
    "Контакты: можно добавить несколько, порядок сохраняется, повтор отправки не дублирует",
    namesOf(three) === "Асель Тестова|Борис Бухгалтеров|Ввод Без Должности",
    namesOf(three)
  )
  record(
    "Контакты: должность необязательна, зарубежный номер не меняется",
    three[2].position === null && three[2].phone === "+44 20 7946 0958 вн. 12" && three[1].phone === "+77010000002"
  )

  await contactAction("add", { tenant_id: second.id, name: "Чужой Контакт", phone: "+77010000003" })
  const inList = (await api(URL_TENANTS)).data.tenants
  record(
    "Контакты: у каждого арендатора свои, в списке те же",
    namesOf(await readContacts(second.id)) === "Чужой Контакт" &&
      JSON.stringify(inList.find((item) => item.id === first.id).contacts) === JSON.stringify(three)
  )

  for (const [name, body] of [
    ["без имени", { name: " ", phone: "+77010000004" }],
    ["без телефона", { name: "Тест", phone: "" }],
    ["с телефоном без цифр", { name: "Тест", phone: "нет" }],
    ["со слишком длинным именем", { name: "а".repeat(161), phone: "+77010000004" }],
  ]) {
    const { status, data } = await contactAction("add", { tenant_id: first.id, ...body })
    record(`Контакты: контакт ${name} отклонён`, status === 400 && Boolean(data?.error), data?.error)
  }

  const [director, bookkeeper] = three
  const edited = await contactAction("update", { ...director, name: "Асель Новая", position: "" })
  const after = edited.data.tenant.contacts
  record(
    "Контакты: правка меняет только один контакт и его место не сдвигает",
    after[0].name === "Асель Новая" && after[0].position === null && JSON.stringify(after[1]) === JSON.stringify(bookkeeper)
  )

  const stale = await contactAction("update", { ...director, name: "Старая вкладка" })
  record(
    "Контакты: правка из устаревшей вкладки не затирает новую",
    stale.status === 409 && (await readContacts(first.id))[0].name === "Асель Новая",
    stale.data?.error
  )

  const removed = await contactAction("delete", { id: bookkeeper.id })
  record(
    "Контакты: удаляется только выбранный",
    namesOf(removed.data.tenant.contacts) === "Асель Новая|Ввод Без Должности"
  )
  const again = await contactAction("delete", { id: bookkeeper.id })
  const editRemoved = await contactAction("update", bookkeeper)
  record("Контакты: удалённый контакт, понятный ответ", again.status === 404 && editRemoved.status === 404, again.data?.error)

  const nobody = await contactAction("add", { tenant_id: 999999999, name: "Тест", phone: "+77010000005" })
  const unknown = await api(URL_TENANTS, { method: "POST", body: { action: "drop", name: "Тест" } })
  record("Контакты: чужой номер арендатора и неизвестное действие отклонены", nobody.status === 404 && unknown.status === 400)
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
