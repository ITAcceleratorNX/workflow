/**
 * Приёмочные сценарии сотрудников и ответственных по заявкам.
 * Запуск: CRM_BASE_URL=... CRM_PASSWORD=... node scripts/staff-acceptance.mjs
 *
 * Создаёт сотрудников и заявки, поэтому запускать только на тестовой базе.
 */

import { signIn } from "./crm-login.mjs"

const base = process.env.CRM_BASE_URL || "http://localhost:5173"
/* Имена и логины не повторяются, поэтому у каждого запуска свой хвост */
const run = Date.now().toString(36)

let failed = 0

function record(name, ok, detail = "") {
  if (!ok) failed += 1
  console.log(`${ok ? "OK" : "FAIL"}  ${name}${ok || !detail ? "" : ` - ${detail}`}`)
}

async function api(path, { method = "GET", body, cookie = "" } = {}) {
  const response = await fetch(`${base}/api/crm/${path}`, {
    method,
    headers: { "Content-Type": "application/json", cookie },
    body: body ? JSON.stringify(body) : undefined,
  })
  return {
    status: response.status,
    data: await response.json().catch(() => null),
    cookie: response.headers.get("set-cookie")?.split(";")[0] ?? "",
  }
}

const enter = (login, password) => api("session", { method: "POST", body: { login, password } })
const as = (cookie) => ({
  list: async () => (await api("users", { cookie })).data.users,
  add: (body) => api("users", { method: "POST", cookie, body: { role: "staff", ...body } }),
  edit: (body) => api("users", { method: "PATCH", cookie, body }),
  act: (action, id) => api("users", { method: "POST", cookie, body: { action, id } }),
  me: async () => (await api("session", { cookie })).data.user,
  leads: async (query = "") => (await api(`leads${query}`, { cookie })).data,
  addLead: (body) => api("leads", { method: "POST", cookie, body }),
  saveLead: (body) => api("leads", { method: "PATCH", cookie, body }),
})

async function rights(admin) {
  const guest = as("")
  const closed = await Promise.all([api("users"), guest.add({ name: "Гость", login: "guest" }), guest.act("disable", 1)])
  record("Без входа раздел закрыт", closed.every((item) => item.status === 401))

  const dana = await admin.add({ name: `  Дана   Проверка ${run} `, login: ` Dana.${run} ` })
  record("Сотрудник добавлен, лишние пробелы убраны", dana.status === 200 && dana.data.user.name === `Дана Проверка ${run}` && dana.data.user.login === `dana.${run}`)
  record("Пароль придумала CRM", /^[a-z2-9]{4}(-[a-z2-9]{4}){3}$/.test(dana.data.password))
  const listed = JSON.stringify(await admin.list())
  record("В списке нет ни пароля, ни хеша", !listed.includes(dana.data.password) && !listed.includes("scrypt"))

  const session = await enter(`dana.${run}`, dana.data.password)
  record("Новый сотрудник входит", session.status === 200 && session.data.user.role === "staff")
  const staff = as(session.cookie)
  const denied = await Promise.all([
    api("users", { cookie: session.cookie }),
    staff.add({ name: "Свой", login: `own.${run}` }),
    staff.edit({ id: dana.data.user.id, name: "Дана", login: `dana.${run}`, role: "admin" }),
    staff.act("reset_password", (await admin.me()).id),
    staff.act("disable", (await admin.me()).id),
  ])
  record("Сотруднику раздел закрыт целиком", denied.every((item) => item.status === 403), denied.map((item) => item.status).join())
  record("Заявки и арендаторы сотруднику открыты", Boolean((await staff.leads()).rows) && (await api("tenants", { cookie: session.cookie })).status === 200)
  return { dana: dana.data, staff, session }
}

async function validation(admin, dana) {
  const bad = await Promise.all([
    admin.add({ name: "", login: `x1.${run}` }),
    admin.add({ name: `Икс ${run}`, login: "икс" }),
    admin.add({ name: `Икс ${run}`, login: `x2.${run}`, role: "owner" }),
    admin.act("fire", dana.user.id),
    admin.act("disable", "abc"),
  ])
  record("Пустое имя, плохой логин, чужая роль и действие отклонены", bad.every((item) => item.status === 400), bad.map((item) => item.status).join())

  const sameName = await admin.add({ name: `дана проверка ${run}`, login: `dana2.${run}` })
  const sameLogin = await admin.add({ name: `Другая ${run}`, login: `DANA.${run}` })
  record("Имя и логин не повторяются", sameName.status === 400 && /именем/.test(sameName.data.error) && sameLogin.status === 400 && /логин/.test(sameLogin.data.error))
  record("Несуществующий сотрудник: 404", (await admin.act("disable", 999999)).status === 404)
}

async function responsible(admin, { dana, staff }) {
  const name = dana.user.name
  const { managers } = await staff.leads()
  record("Сотрудник сразу есть в списке ответственных", managers.active.includes(name))

  const lead = (await staff.addLead({ name: `Клиент ${run}`, manager: name })).data.lead
  record("Заявка создаётся с ответственным", lead?.manager === name)
  const stranger = await staff.saveLead({ id: lead.id, manager: "Менеджер 2" })
  record("Чужое имя назначить нельзя", stranger.status === 400 && (await staff.addLead({ name: "Клиент", manager: "Менеджер 2" })).status === 400)

  const renamed = `Дана Новая ${run}`
  const edited = await admin.edit({ id: dana.user.id, name: renamed, login: dana.user.login, role: "staff" })
  const mine = await staff.leads(`?manager=${encodeURIComponent(renamed)}`)
  record("Исправленное имя поменялось и в заявке", edited.status === 200 && mine.total === 1 && mine.rows[0].id === lead.id)
  record("Прежнего имени в фильтре нет", !mine.managers.active.includes(name) && !mine.managers.past.includes(name))
  return { lead, renamed }
}

async function access(admin, { dana, session, staff }, { lead, renamed }) {
  const fresh = await admin.act("reset_password", dana.user.id)
  record("Новый пароль закрывает прежний вход", fresh.status === 200 && (await staff.me()) === null)
  record("Прежний пароль не подходит, новый подходит",
    (await enter(dana.user.login, dana.password)).status === 401 && (await enter(dana.user.login, fresh.data.password)).status === 200)

  const again = await enter(dana.user.login, fresh.data.password)
  record("Доступ закрывается", (await admin.act("disable", dana.user.id)).data.user.disabled === true)
  record("Отключённый теряет вход сразу и не может войти",
    (await api("leads", { cookie: again.cookie })).status === 401 && (await enter(dana.user.login, fresh.data.password)).status === 401)

  const { managers, rows } = await admin.leads(`?manager=${encodeURIComponent(renamed)}`)
  record("Отключённый остаётся в заявке и в фильтре, но не в выборе", rows[0]?.manager === renamed && managers.past.includes(renamed) && !managers.active.includes(renamed))
  record("Заявку с прежним ответственным можно сохранить", (await admin.saveLead({ id: lead.id, manager: renamed, company: "ТОО Проверка" })).status === 200)
  await admin.saveLead({ id: lead.id, manager: null })
  record("Назначить отключённого нельзя", (await admin.saveLead({ id: lead.id, manager: renamed })).status === 400)

  record("Доступ возвращается с тем же паролем",
    (await admin.act("enable", dana.user.id)).data.user.disabled === false && (await enter(dana.user.login, fresh.data.password)).status === 200)
  record("Старая cookie после возврата не оживает", (await as(session.cookie).me()) === null && (await as(again.cookie).me()) === null)
}

async function lastAdmin(admin) {
  const me = await admin.me()
  const self = await Promise.all([
    admin.act("disable", me.id),
    admin.act("reset_password", me.id),
    admin.edit({ id: me.id, name: me.name, login: me.login, role: "staff" }),
  ])
  record("Себя нельзя отключить, разжаловать и сбросить", self.every((item) => item.status === 400), self.map((item) => item.status).join())
  record("Своё имя можно исправить", (await admin.edit({ id: me.id, name: me.name, login: me.login, role: "admin" })).status === 200)

  const pair = []
  for (const letter of ["a", "b"]) {
    const { data } = await admin.add({ name: `Админ ${letter} ${run}`, login: `admin-${letter}.${run}`, role: "admin" })
    pair.push({ id: data.user.id, api: as((await enter(data.user.login, data.password)).cookie) })
  }
  const [a, b] = pair
  const duel = await Promise.all([a.api.act("disable", b.id), b.api.act("disable", a.id)])
  const statuses = duel.map((item) => item.status).sort()
  record("Два администратора не отключают друг друга разом", statuses[0] === 200 && [401, 403].includes(statuses[1]), statuses.join())

  for (const { id } of pair) await admin.act("disable", id)
}

try {
  const admin = as(await signIn(base))
  const people = await rights(admin)
  await validation(admin, people.dana)
  const lead = await responsible(admin, people)
  await access(admin, people, lead)
  await lastAdmin(admin)
} catch (error) {
  failed += 1
  console.error("FAIL ", error)
}
console.log(failed ? `\nПровалено: ${failed}` : "\nВсе сценарии прошли")
process.exitCode = failed ? 1 : 0
