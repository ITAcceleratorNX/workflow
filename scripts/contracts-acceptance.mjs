/**
 * Приёмочные сценарии договоров: карточка, сроки, документы PDF и ссылками.
 * Запуск: CRM_BASE_URL=... CRM_PASSWORD=... node scripts/contracts-acceptance.mjs
 *
 * Создаёт тестовый бизнес-центр и арендаторов, поэтому запускать только на тестовой базе.
 */

import crypto from "node:crypto"

const base = process.env.CRM_BASE_URL || "http://localhost:5173"
const password = process.env.CRM_PASSWORD || "crm-test"
const MB = 1024 * 1024

let failed = 0
let cookie = ""

function record(name, ok, detail = "") {
  if (!ok) failed += 1
  console.log(`${ok ? "OK" : "FAIL"}  ${name}${detail ? ` - ${detail}` : ""}`)
}

async function api(path, { method = "GET", body, auth = true, key = crypto.randomUUID() } = {}) {
  const response = await fetch(`${base}/api/crm/${path}`, {
    method,
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(auth ? { cookie } : {}) },
    body: body ? JSON.stringify({ ...body, idempotency_key: key }) : undefined,
  })
  return { status: response.status, data: await response.json().catch(() => null), response }
}

const post = (path, body, options) => api(path, { method: "POST", body, ...options })
const patch = (path, body) => api(path, { method: "PATCH", body })

async function upload(contractId, file, { name = "Договор.pdf", auth = true, chunked = false } = {}) {
  const response = await fetch(`${base}/api/crm/files?contract_id=${contractId}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/pdf",
      ...(name === null ? {} : { "X-File-Name": encodeURIComponent(name) }),
      ...(auth ? { cookie } : {}),
    },
    /* Поток без Content-Length: размер сервер узнаёт только по ходу чтения */
    body: chunked ? new Blob([file]).stream() : file,
    ...(chunked ? { duplex: "half" } : {}),
  })
  return { status: response.status, data: await response.json().catch(() => null) }
}

async function download(id, { auth = true } = {}) {
  const response = await fetch(`${base}/api/crm/files?id=${id}`, { headers: auth ? { cookie } : {} })
  return { status: response.status, headers: response.headers, bytes: Buffer.from(await response.arrayBuffer()) }
}

const pdf = (text, size = 0) => Buffer.concat([Buffer.from(`%PDF-1.4\n% ${text}\n`), Buffer.alloc(size, 32), Buffer.from("\n%%EOF\n")])

/** Дата по Алматы со сдвигом в днях. */
const day = (shift) =>
  new Date(Date.now() + shift * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Asia/Almaty" })

const unitsOf = (building) =>
  Object.fromEntries(
    building.floors.flatMap((floor) => floor.blocks.flatMap((block) => block.units)).map((unit) => [unit.name, unit])
  )

async function createOffices() {
  const area = { total_area: "400", rentable_area: "400" }
  let { building } = (await post("buildings", { name: "Тест договоров", address: "Алматы", ...area })).data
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
  const guests = await Promise.all([
    api("contracts?id=1", { auth: false }),
    post("contracts", { number: "1" }, { auth: false }),
    upload(1, pdf("гость"), { auth: false }),
  ])
  record("Без входа договоры закрыты", guests.every((item) => item.status === 401))

  const login = await post("session", { password }, { auth: false })
  cookie = login.response.headers.get("set-cookie")?.split(";")[0] ?? ""
  if (!cookie) throw new Error(`Нет сессии: ${login.status}`)

  const building = await createOffices()
  const id = Object.fromEntries(Object.entries(unitsOf(building)).map(([name, unit]) => [name, unit.id]))
  const first = (await post("tenants", { name: "Договор Первый" })).data.tenant
  const second = (await post("tenants", { name: "Договор Второй" })).data.tenant
  const assign = (name, tenant) => post("leases", { unit_id: id[name], tenant_id: tenant.id })
  await assign("101", first)
  await assign("102", first)
  await assign("103", second)

  const leaseOf = async (name) =>
    unitsOf((await api(`buildings?id=${building.id}`)).data.building)[name].lease
  const tenantOf = async (tenant) => (await api(`tenants?id=${tenant.id}`)).data.tenant
  const read = async (contract) => (await api(`contracts?id=${contract.id}`)).data.contract

  record("У нового арендатора договоров нет", first.contracts.length === 0 && (await leaseOf("101")).contracts.length === 0)

  const draft = { tenant_id: first.id, number: "№ 12/2026", starts_on: day(-300), ends_on: day(65), unit_ids: [id["101"], id["102"]] }
  const key = crypto.randomUUID()
  const created = await post("contracts", draft, { key })
  const contract = created.data?.contract
  record(
    "Договор на два офиса создан, лишний знак номера убран",
    contract?.number === "12/2026" &&
      contract.tenant.id === first.id &&
      contract.starts_on === day(-300) &&
      contract.ends_on === day(65) &&
      !contract.ended &&
      contract.offices.map((office) => office.name).join() === "101,102" &&
      contract.offices.every((office) => office.occupied && !office.archived) &&
      contract.documents.length === 0,
    created.data?.error
  )

  const repeat = await post("contracts", draft, { key })
  record(
    "Повтор той же отправки не создаёт второй договор",
    repeat.data?.contract.id === contract.id && (await tenantOf(first)).contracts.length === 1
  )

  const inOffices = [await leaseOf("101"), await leaseOf("102"), await leaseOf("103")]
  record(
    "Договор виден только в своих офисах",
    inOffices[0].contracts[0]?.id === contract.id && inOffices[1].contracts[0]?.id === contract.id && inOffices[2].contracts.length === 0
  )

  const wrong = {
    "без номера": { ...draft, number: " № " },
    "без офисов": { ...draft, unit_ids: [] },
    "дата 31 февраля": { ...draft, ends_on: "2027-02-31" },
    "год 0026": { ...draft, starts_on: "0026-01-01" },
    "конец раньше начала": { ...draft, starts_on: day(10), ends_on: day(5) },
    "чужой офис": { ...draft, unit_ids: [id["101"], id["103"]] },
    "свободный офис": { ...draft, unit_ids: [id["104"]] },
    "длинный номер": { ...draft, number: "1".repeat(61) },
  }
  const answers = []
  for (const [name, body] of Object.entries(wrong)) answers.push([name, await post("contracts", body)])
  record(
    "Неверные данные отклонены",
    answers.every(([, item]) => item.status === 400 && item.data.error) && (await tenantOf(first)).contracts.length === 1,
    answers.map(([name, item]) => `${name}: ${item.data?.error}`).join(" | ")
  )

  const missing = [
    await post("contracts", { ...draft, tenant_id: 999999999 }),
    await api("contracts?id=999999999"),
    await upload(999999999, pdf("нет договора")),
    await post("contracts", { action: "add_link", contract_id: 999999999, url: "https://example.com" }),
  ]
  record("Несуществующий договор и арендатор: 404", missing.every((item) => item.status === 404))

  const edit = { id: contract.id, number: "12/2026-1", starts_on: "", ends_on: day(-1), unit_ids: [id["101"], id["102"]] }
  const edited = await patch("contracts", { ...edit, revision: contract.revision })
  record(
    "Договор изменён, вчерашний срок считается истёкшим",
    edited.data?.contract?.number === "12/2026-1" && edited.data.contract.starts_on === null && edited.data.contract.ended && (await leaseOf("101")).expired,
    edited.data?.error
  )

  const stale = await patch("contracts", { ...edit, number: "старая вкладка", revision: contract.revision })
  record("Старая вкладка не затирает чужую правку", stale.status === 409 && (await read(contract)).number === "12/2026-1", stale.data?.error)

  const today = await patch("contracts", { ...edit, ends_on: day(0), revision: edited.data.contract.revision })
  record("В последний день договор ещё действует", !today.data.contract.ended && !(await leaseOf("101")).expired)
  await patch("contracts", { ...edit, revision: today.data.contract.revision })

  const next = (await post("contracts", { tenant_id: first.id, number: "13", unit_ids: [id["101"]] })).data.contract
  const renewed = await leaseOf("101")
  record(
    "Новый договор без срока снимает отметку, старый остаётся в списке",
    renewed.contracts.map((item) => item.id).join() === `${next.id},${contract.id}` && !renewed.expired && (await leaseOf("102")).expired
  )

  const source = pdf("первый", 5000)
  const name = "Договор аренды (офис 101)*'.pdf"
  const uploaded = await upload(contract.id, source, { name })
  const document = uploaded.data?.contract?.documents[0]
  const file = await download(document?.file_id)
  record(
    "PDF загружен и скачивается без изменений",
    document?.name === name && document.size === source.length && document.url === null && file.bytes.equals(source),
    uploaded.data?.error
  )
  const disposition = file.headers.get("content-disposition") ?? ""
  record(
    "PDF открывается в браузере под своим именем и не остаётся в кеше",
    file.headers.get("content-type") === "application/pdf" &&
      disposition.startsWith("inline;") &&
      decodeURIComponent(disposition.split("''")[1]) === name &&
      file.headers.get("cache-control") === "private, no-store" &&
      file.headers.get("x-content-type-options") === "nosniff",
    disposition
  )
  record("Без входа PDF не открыть", (await download(document.file_id, { auth: false })).status === 401)

  const rejected = {
    "не PDF": await upload(contract.id, Buffer.from("<html>договор</html>"), { name: "договор.pdf" }),
    "пустой": await upload(contract.id, Buffer.alloc(0)),
    "больше 20 МБ": await upload(contract.id, pdf("большой", 20 * MB)),
    "больше 20 МБ потоком": await upload(contract.id, pdf("большой", 20 * MB), { chunked: true }),
  }
  record(
    "Неподходящие файлы отклонены",
    rejected["не PDF"].status === 400 &&
      rejected["пустой"].status === 400 &&
      rejected["больше 20 МБ"].status === 413 &&
      rejected["больше 20 МБ потоком"].status === 413 &&
      (await read(contract)).documents.length === 1,
    Object.values(rejected).map((item) => item.data?.error).join(" | ")
  )

  const large = await upload(contract.id, pdf("почти предел", 20 * MB - 100), { name: null })
  record("PDF почти 20 МБ без имени принят", large.data?.contract?.documents[1]?.name === "Договор.pdf", large.data?.error)

  const link = (url, title = "") => post("contracts", { action: "add_link", contract_id: contract.id, url, name: title })
  await link("https://drive.google.com/file/d/abc/view?usp=sharing", "Скан на Google Диске")
  const linked = (await link("disk.yandex.kz/i/договор")).data.contract.documents
  record(
    "Документы ссылкой: с названием и без",
    linked.length === 4 &&
      linked[2].name === "Скан на Google Диске" &&
      linked[2].url === "https://drive.google.com/file/d/abc/view?usp=sharing" &&
      linked[2].file_id === null &&
      linked[3].name === "disk.yandex.kz" &&
      linked[3].url.startsWith("https://disk.yandex.kz/i/")
  )

  const badLinks = []
  for (const url of ["", "javascript:alert(1)", "javascript://example.com/%0Aalert(1)", "file:///etc/passwd", "договор на диске", "C:\\docs\\1.pdf", "mailto:a@b.kz", "localhost"]) {
    badLinks.push(await link(url))
  }
  record("Опасные и неполные ссылки отклонены", badLinks.every((item) => item.status === 400), badLinks[1].data?.error)

  const removed = await post("contracts", { action: "delete_document", id: document.id })
  const removedAgain = await post("contracts", { action: "delete_document", id: document.id })
  record(
    "Документ удалён вместе с файлом, остальные на месте",
    removed.data?.contract.documents.length === 3 && (await download(document.file_id)).status === 404 && removedAgain.status === 404,
    removedAgain.data?.error
  )

  const card = await tenantOf(first)
  record(
    "В карточке арендатора все договоры с офисами",
    card.contracts.map((item) => `${item.number}:${item.offices.join("+")}`).join() === "13:101,12/2026-1:101+102"
  )

  await post("leases", { action: "release", id: (await leaseOf("102")).id })
  const kept = await read(contract)
  const keptEdit = await patch("contracts", { ...edit, revision: kept.revision })
  record(
    "Освобождённый офис остаётся в договоре, договор можно править",
    kept.offices.map((office) => office.occupied).join() === "true,false" && keptEdit.status === 200,
    keptEdit.data?.error
  )
  await assign("102", second)
  record("Новый арендатор офиса не видит чужих договоров", (await leaseOf("102")).contracts.length === 0)

  const fileId = kept.documents.find((item) => item.file_id).file_id
  const deleted = await post("contracts", { action: "delete", id: contract.id })
  record(
    "Договор удалён с документами, второй договор остался",
    deleted.data?.ok === true &&
      (await api(`contracts?id=${contract.id}`)).status === 404 &&
      (await download(fileId)).status === 404 &&
      (await leaseOf("101")).contracts.map((item) => item.id).join() === String(next.id)
  )
  record("Повторное удаление: понятный ответ", (await post("contracts", { action: "delete", id: contract.id })).status === 404)
  record("Неизвестное действие отклонено", (await post("contracts", { action: "toString", id: next.id })).status === 400)

  if (failed > 0) process.exitCode = 1
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
