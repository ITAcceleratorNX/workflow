/**
 * Приёмочные сценарии истории лида: события, комментарии, поиск и выгрузка.
 * Запуск: CRM_BASE_URL=... CRM_PASSWORD=... node scripts/history-acceptance.mjs
 *
 * Создаёт заявки и сотрудника, поэтому запускать только на тестовой базе.
 */

import crypto from "node:crypto"
import { signIn } from "./crm-login.mjs"

const base = process.env.CRM_BASE_URL || "http://localhost:5173"
const run = Date.now().toString(36)

let failed = 0

function record(name, ok, detail = "") {
  if (!ok) failed += 1
  console.log(`${ok ? "OK" : "FAIL"}  ${name}${ok || !detail ? "" : ` - ${detail}`}`)
}

async function call(path, { method = "GET", body, cookie = "" } = {}) {
  const response = await fetch(`${base}/api/${path}`, {
    method,
    headers: { "Content-Type": "application/json", cookie },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await response.text()
  let data = text
  try {
    data = JSON.parse(text)
  } catch {
    /* выгрузка приходит текстом */
  }
  return { status: response.status, data, cookie: response.headers.get("set-cookie")?.split(";")[0] ?? "" }
}

const as = (cookie) => ({
  add: async (body) => (await call("crm/leads", { method: "POST", cookie, body })).data.lead,
  save: (id, body) => call("crm/leads", { method: "PATCH", cookie, body: { id, ...body } }),
  remove: (id) => call(`crm/leads?id=${id}`, { method: "DELETE", cookie }),
  find: async (q) => (await call(`crm/leads?q=${encodeURIComponent(q)}`, { cookie })).data.rows,
  csv: async (q) => (await call(`crm/export?q=${encodeURIComponent(q)}`, { cookie })).data,
  feed: async (id) => (await call(`crm/lead-events?lead_id=${id}`, { cookie })).data.events,
  comment: (id, body, key = crypto.randomUUID()) =>
    call("crm/lead-events", { method: "POST", cookie, body: { lead_id: id, body, idempotency_key: key } }),
  users: (method, body) => call("crm/users", { method, cookie, body }),
})

const kinds = (events) => events.map((event) => event.kind).join()

async function fromSite(admin) {
  const phone = `+7700${String(Date.now()).slice(-7)}`
  await call("whatsapp-lead", { method: "POST", body: { phone, property: "Venus", placement: "hero", page: "/venus" } })
  const [lead] = await admin.find(phone)
  const [first, ...rest] = await admin.feed(lead.id)
  record("История заявки с сайта начинается с самой заявки", first.kind === "created" && rest.length === 0 && first.created_at === lead.created_at)
  record("У заявки с сайта нет автора, есть источник и текст клиента", first.author === null && first.data.source === "site" && first.data.source_label === "WhatsApp" && /WhatsApp/.test(first.data.form_comment))
}

async function events(admin, staff, names) {
  const lead = await admin.add({ name: `Клиент ${run}`, form_comment: "Нужен офис", comment: "  Первый звонок  " })
  let feed = await admin.feed(lead.id)
  record("Ручная заявка: автор и первый комментарий", kinds(feed) === "created,comment" && feed.every((event) => event.author === names.admin) && feed[1].body === "Первый звонок")

  await staff.save(lead.id, { status: "Связались" })
  feed = await admin.feed(lead.id)
  const status = feed.at(-1)
  record("Смена статуса: кто, когда, что было и стало",
    status.kind === "status" && status.author === names.staff && status.data.before.status === "Новые" && status.data.after.status === "Связались" && Math.abs(Date.now() - new Date(status.created_at)) < 60_000)

  await staff.save(lead.id, {
    processing: "В работе", manager: names.staff,
    next_action: "Назначить просмотр", next_action_date: "2027-01-15", next_action_time: "10:30",
    viewing_property: "Venus", viewing_date: "2027-01-20",
    company: "ТОО Проверка", budget_month: 500000,
  })
  feed = (await admin.feed(lead.id)).slice(3)
  record("Одно сохранение: по событию на обработку, ответственного, действие и просмотр", kinds(feed) === "processing,manager,next_action,viewing", kinds(feed))
  const next = feed.find((event) => event.kind === "next_action")
  record("Дата и время хранятся вместе с действием", JSON.stringify(next?.data.after) === JSON.stringify({ next_action: "Назначить просмотр", next_action_date: "2027-01-15", next_action_time: "10:30" }), JSON.stringify(next?.data))

  const count = (await admin.feed(lead.id)).length
  await staff.save(lead.id, { status: "Связались", next_action_date: "2027-01-15", company: "ТОО Другая", area_from: 50 })
  record("Повтор тех же значений и прочие поля в историю не попадают", (await admin.feed(lead.id)).length === count)

  const refused = await staff.save(lead.id, { status: "Отказ / Нецелевые" })
  record("Отклонённая правка не оставляет следа", refused.status === 400 && (await admin.feed(lead.id)).length === count)
  await staff.save(lead.id, { status: "Отказ / Нецелевые", outcome: "Отказался", reject_reason: "Высокая стоимость" })
  feed = (await admin.feed(lead.id)).slice(count)
  record("Отказ: статус, итог и причина", kinds(feed) === "status,outcome" && feed[1].data.after.reject_reason === "Высокая стоимость", JSON.stringify(feed.map((event) => event.data)))

  await admin.save(lead.id, { archived: true })
  await admin.save(lead.id, { archived: true })
  await admin.save(lead.id, { archived: false })
  record("Архив и возврат записаны по одному разу", kinds((await admin.feed(lead.id)).slice(count + 2)) === "archived,restored")

  const race = await admin.add({ name: `Гонка ${run}` })
  await Promise.all([admin.save(race.id, { status: "Связались" }), staff.save(race.id, { status: "Переговоры" })])
  const [one, two] = (await admin.feed(race.id)).filter((event) => event.kind === "status")
  record("Две правки разом: вторая продолжает первую", one.data.before.status === "Новые" && two.data.before.status === one.data.after.status)
  return lead
}

async function comments(admin, staff, names, lead) {
  const before = (await admin.find(`Клиент ${run}`))[0]
  const text = `Обсудили "условия"; ждут\nКП до пятницы ${run}zz`
  const key = crypto.randomUUID()
  const [added] = await Promise.all([staff.comment(lead.id, text, key)])
  await staff.comment(lead.id, text, key)
  const own = (await admin.feed(lead.id)).filter((event) => event.body === text)
  record("Комментарий с автором, повторная отправка не дублирует", added.status === 200 && own.length === 1 && own[0].author === names.staff && added.data.event.id === own[0].id)

  const bad = await Promise.all([staff.comment(lead.id, "   "), staff.comment(lead.id, "я".repeat(4001)), staff.comment(999999, "нет"), staff.comment("abc", "нет")])
  record("Пустой, слишком длинный и чужой номер отклонены", bad.map((item) => item.status).join() === "400,400,404,400", bad.map((item) => item.status).join())
  const wrong = await Promise.all(["PATCH", "DELETE"].map((method) => call("crm/lead-events", { method, cookie: staff.cookie, body: { id: own[0].id } })))
  record("Исправить и удалить запись нельзя", wrong.every((item) => item.status === 405))
  record("Без входа история закрыта", (await as("").comment(lead.id, "гость")).status === 401 && (await call(`crm/lead-events?lead_id=${lead.id}`)).status === 401)

  const found = await admin.find(`${run}ZZ`)
  record("Поиск находит заявку по тексту комментария", found.length === 1 && found[0].id === lead.id)
  record("Комментарий обновляет дату изменения заявки", new Date(found[0].updated_at) > new Date(before.updated_at))
  record("Старого поля в ответе нет", !("manager_comment" in found[0]))

  const csv = await admin.csv(`${run}zz`)
  record("CSV: колонка «Комментарии» вместо прежней", csv.includes(";Комментарии;") && !csv.includes("Комментарий менеджера"))
  record("CSV: все комментарии с датой и автором, кавычки не ломают файл",
    csv.includes(`${names.admin}: Первый звонок\n`) && csv.includes(`${names.staff}: Обсудили ""условия""; ждут\nКП`) && /"\d{2}\.\d{2}\.\d{4}, \d{2}:\d{2}, /.test(csv))
}

async function people(admin, staff, names, lead, id) {
  const renamed = `Ерлан Новый ${run}`
  await admin.users("PATCH", { id, name: renamed, login: `erlan.${run}`, role: "staff" })
  const feed = await admin.feed(lead.id)
  const manager = feed.find((event) => event.kind === "manager")
  record("Исправленное имя видно в авторе и в смене ответственного", manager.author === renamed && manager.data.after.manager === renamed && !JSON.stringify(feed).includes(names.staff))

  await admin.users("POST", { action: "disable", id })
  record("Имя отключённого сотрудника остаётся в истории", (await admin.feed(lead.id)).some((event) => event.author === renamed))

  const last = ["Последний звонок", crypto.randomUUID()]
  await admin.comment(lead.id, ...last)
  record("Удаление заявки удаляет и историю", (await admin.remove(lead.id)).status === 200 && (await call(`crm/lead-events?lead_id=${lead.id}`, { cookie: admin.cookie })).status === 404)
  record("Повтор отправки после удаления заявки не возвращает текст", (await admin.comment(lead.id, ...last)).status === 404)
}

try {
  const cookie = await signIn(base)
  const admin = { cookie, ...as(cookie) }
  const names = { admin: (await call("crm/session", { cookie })).data.user.name, staff: `Ерлан Проверка ${run}` }
  const { data } = await admin.users("POST", { name: names.staff, login: `erlan.${run}`, role: "staff" })
  const session = await call("crm/session", { method: "POST", body: { login: data.user.login, password: data.password } })
  const staff = { cookie: session.cookie, ...as(session.cookie) }

  await fromSite(admin)
  const lead = await events(admin, staff, names)
  await comments(admin, staff, names, lead)
  await people(admin, staff, names, lead, data.user.id)
} catch (error) {
  failed += 1
  console.error("FAIL ", error)
}
console.log(failed ? `\nПровалено: ${failed}` : "\nВсе сценарии прошли")
process.exitCode = failed ? 1 : 0
