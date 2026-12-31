/**
 * Приёмочные сценарии аренды: назначить арендатора и освободить офис.
 * Запуск: CRM_BASE_URL=... CRM_PASSWORD=... node scripts/leases-acceptance.mjs
 *
 * Создаёт тестовый бизнес-центр и арендаторов, поэтому запускать только на тестовой базе.
 */

import crypto from "node:crypto"

const base = process.env.CRM_BASE_URL || "http://localhost:5173"
const password = process.env.CRM_PASSWORD || "crm-test"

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

const post = (path, body, options) => api(`/api/crm/${path}`, { method: "POST", body, ...options })
const lease = (body, options) => post("leases", body, options)
const unitsOf = (building) =>
  Object.fromEntries(
    building.floors.flatMap((floor) => floor.blocks.flatMap((block) => block.units)).map((unit) => [unit.name, unit])
  )

async function createOffices() {
  const area = { total_area: "400", rentable_area: "400" }
  let { building } = (await post("buildings", { name: "Тест аренды", address: "Алматы", ...area })).data
  const add = async (path, body) => {
    building = (await post(path, { ...body, revision: building.revision })).data.building
  }
  await add("floors", { building_id: building.id, name: "1", rentable_area: "400" })
  await add("blocks", { floor_id: building.floors[0].id, label: "А", area: "400" })
  await add("units", {
    block_id: building.floors[0].blocks[0].id,
    units: ["101", "102", "103", "104"].map((name) => ({ name, area: "100" })),
  })
  return building
}

async function main() {
  const guest = await lease({ unit_id: 1, tenant_id: 1 }, { auth: false })
  record("Без входа назначить нельзя", guest.status === 401)

  const login = await post("session", { password }, { auth: false })
  cookie = login.response.headers.get("set-cookie")?.split(";")[0] ?? ""
  if (!cookie) throw new Error(`Нет сессии: ${login.status}`)

  const building = await createOffices()
  const offices = unitsOf(building)
  const first = (await post("tenants", { name: "Аренда Первый" })).data.tenant
  const second = (await post("tenants", { name: "Аренда Второй" })).data.tenant
  const reload = async () => (await api(`/api/crm/buildings?id=${building.id}`)).data.building
  const officesOf = async (tenant) => (await api(`/api/crm/tenants?id=${tenant.id}`)).data.tenant.offices

  record("Новый офис свободен", Object.values(offices).every((unit) => unit.lease === null))
  record("У нового арендатора офисов нет", first.offices.length === 0)

  const key = crypto.randomUUID()
  const assigned = await lease({ unit_id: offices["101"].id, tenant_id: first.id }, { key })
  const current = assigned.data?.building && unitsOf(assigned.data.building)["101"].lease
  record(
    "Арендатор назначен, договора нет, срок не истёк",
    current?.tenant.id === first.id && current.tenant.name === first.name && current.contracts.length === 0 && !current.expired,
    assigned.data?.error
  )

  const repeat = await lease({ unit_id: offices["101"].id, tenant_id: first.id }, { key })
  record("Повтор той же отправки не даёт ошибки", repeat.status === 200)

  const saved = unitsOf(await reload())
  record(
    "После повторного чтения занят только этот офис",
    saved["101"].lease?.id === current.id && ["102", "103", "104"].every((name) => saved[name].lease === null)
  )

  const single = await api(`/api/crm/units?id=${offices["101"].id}`)
  const list = await api(`/api/crm/units?building_id=${building.id}`)
  record(
    "Карточка и список офисов отвечают так же",
    single.data.unit.lease?.id === current.id && list.data.units.filter((unit) => unit.lease).length === 1
  )

  const taken = await lease({ unit_id: offices["101"].id, tenant_id: second.id })
  record("Занятый офис другому не отдать", taken.status === 409, taken.data?.error)

  await lease({ unit_id: offices["102"].id, tenant_id: first.id })
  const two = await officesOf(first)
  record(
    "Один арендатор занимает несколько офисов, они видны в его карточке",
    two.map((office) => office.name).join() === "101,102" && two[0].building_id === building.id && two[0].block_label === "А"
  )

  const race = await Promise.all(
    [first, second].map((tenant) => lease({ unit_id: offices["103"].id, tenant_id: tenant.id }))
  )
  record("Две вкладки назначают одновременно: успех один", race.map((item) => item.status).sort().join("/") === "200/409")

  const { revision } = await reload()
  const archive = await post("units", { action: "archive", id: offices["101"].id, revision })
  const split = await post("units", {
    action: "split",
    id: offices["101"].id,
    revision,
    units: [
      { name: "101а", area: "50" },
      { name: "101б", area: "50" },
    ],
  })
  const merge = await post("units", { action: "merge", ids: [offices["104"].id, offices["101"].id], name: "110", revision })
  record(
    "Занятый офис нельзя разделить, объединить и убрать в архив",
    [archive, split, merge].every((item) => item.status === 409 && item.data.error.includes("Офис 101 занят")),
    merge.data?.error
  )

  const renamed = await api("/api/crm/units", {
    method: "PATCH",
    body: { id: offices["101"].id, name: "101-1", area: "90", revision },
  })
  record("Номер и площадь занятого офиса менять можно", unitsOf(renamed.data.building)["101-1"]?.lease?.id === current.id)

  const released = await lease({ action: "release", id: current.id })
  record("Офис освобождён", unitsOf(released.data.building)["101-1"].lease === null, released.data?.error)
  record("Освобождённый офис пропал из карточки арендатора", (await officesOf(first)).every((office) => office.name !== "101-1"))

  const again = await lease({ action: "release", id: current.id })
  record("Повторное освобождение: понятный ответ", again.status === 409, again.data?.error)

  const next = await lease({ unit_id: offices["101"].id, tenant_id: second.id })
  const nextLease = unitsOf(next.data.building)["101-1"].lease
  const staleRelease = await lease({ action: "release", id: current.id })
  record(
    "Старая вкладка не освободит офис нового арендатора",
    nextLease.tenant.id === second.id && staleRelease.status === 409 && unitsOf(await reload())["101-1"].lease?.id === nextLease.id
  )

  await lease({ action: "release", id: nextLease.id })
  const archived = await post("units", { action: "archive", id: offices["101"].id, revision: (await reload()).revision })
  record("После освобождения офис уходит в архив", archived.status === 200, archived.data?.error)

  const toArchived = await lease({ unit_id: offices["101"].id, tenant_id: first.id })
  const noTenant = await lease({ unit_id: offices["104"].id, tenant_id: 999999999 })
  const noUnit = await lease({ tenant_id: first.id })
  record(
    "Архивный офис, чужой номер и пустой запрос отклонены",
    toArchived.status === 404 && noTenant.status === 404 && noUnit.status === 400,
    [toArchived, noTenant, noUnit].map((item) => item.data?.error).join(" | ")
  )

  if (failed > 0) process.exitCode = 1
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
