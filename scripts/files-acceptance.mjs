/**
 * Приёмочные сценарии файлов CRM: фото офиса.
 * Запуск: CRM_BASE_URL=... CRM_PASSWORD=... node scripts/files-acceptance.mjs
 *
 * Создаёт тестовый бизнес-центр, поэтому запускать только на тестовой базе.
 */

import crypto from "node:crypto"
import sharp from "sharp"

const base = process.env.CRM_BASE_URL || "http://127.0.0.1:5173"
const password = process.env.CRM_PASSWORD || "crm-test"
const MB = 1024 * 1024

let failed = 0
let cookie = ""

function record(name, ok, detail = "") {
  if (!ok) failed += 1
  console.log(`${ok ? "OK" : "FAIL"}  ${name}${detail ? ` - ${detail}` : ""}`)
}

async function api(path, { method = "GET", body, auth = true } = {}) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(auth ? { cookie } : {}),
    },
    body: body ? JSON.stringify({ ...body, idempotency_key: crypto.randomUUID() }) : undefined,
  })
  return { status: response.status, data: await response.json().catch(() => null), response }
}

async function upload(unitId, file, { type = "image/jpeg", auth = true, chunked = false } = {}) {
  const response = await fetch(`${base}/api/crm/files?unit_id=${unitId}`, {
    method: "POST",
    headers: { "Content-Type": type, ...(auth ? { cookie } : {}) },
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

const flat = (color, width = 2400, height = 1200) =>
  sharp({ create: { width, height, channels: 3, background: color } })

async function mainColor(bytes) {
  const { dominant } = await sharp(bytes).stats()
  return Object.entries(dominant).sort((a, b) => b[1] - a[1])[0][0]
}

const unitsOf = (building) =>
  Object.fromEntries(
    building.floors.flatMap((floor) => floor.blocks.flatMap((block) => block.units)).map((unit) => [unit.name, unit])
  )

async function createOffices() {
  const area = { total_area: "300", rentable_area: "300" }
  let building = (
    await api("/api/crm/buildings", { method: "POST", body: { name: "Тест файлов", address: "Алматы", ...area } })
  ).data.building
  building = (
    await api("/api/crm/floors", {
      method: "POST",
      body: { building_id: building.id, name: "1", rentable_area: "300", revision: building.revision },
    })
  ).data.building
  building = (
    await api("/api/crm/blocks", {
      method: "POST",
      body: { floor_id: building.floors[0].id, label: "А", area: "300", revision: building.revision },
    })
  ).data.building
  return (
    await api("/api/crm/units", {
      method: "POST",
      body: {
        block_id: building.floors[0].blocks[0].id,
        revision: building.revision,
        units: ["101", "102", "103"].map((name) => ({ name, area: "100" })),
      },
    })
  ).data.building
}

async function main() {
  const login = await api("/api/crm/session", { method: "POST", body: { password }, auth: false })
  cookie = login.response.headers.get("set-cookie")?.split(";")[0] ?? ""
  if (!cookie) throw new Error(`Нет сессии: ${login.status}`)

  const building = await createOffices()
  const units = unitsOf(building)
  const read = async () => unitsOf((await api(`/api/crm/buildings?id=${building.id}`)).data.building)
  record("У нового офиса фото нет", units["101"].photo_file_id === null)

  const red = await flat("#d01010").jpeg().toBuffer()
  const green = await flat("#10a010").png().toBuffer()
  const blue = await flat("#1010d0").jpeg().toBuffer()

  const guestUpload = await upload(units["101"].id, red, { auth: false })
  record("Без входа загрузка запрещена", guestUpload.status === 401, `status ${guestUpload.status}`)

  const first = await upload(units["101"].id, red)
  const second = await upload(units["102"].id, green, { type: "image/png" })
  record("JPG и PNG загружаются", first.status === 200 && second.status === 200, first.data?.error ?? second.data?.error)

  let saved = await read()
  const redId = saved["101"].photo_file_id
  const greenId = saved["102"].photo_file_id
  record("Фото остаётся после повторного чтения", Boolean(redId && greenId) && saved["103"].photo_file_id === null)

  const redFile = await download(redId)
  const greenFile = await download(greenId)
  record(
    "У каждого офиса своё фото",
    (await mainColor(redFile.bytes)) === "r" && (await mainColor(greenFile.bytes)) === "g"
  )

  const meta = await sharp(redFile.bytes).metadata()
  record(
    "Фото уменьшено до 1600 px и отдаётся как WebP",
    meta.width === 1600 && meta.height === 800 && redFile.headers.get("content-type") === "image/webp",
    `${meta.width}x${meta.height}, ${redFile.bytes.length} байт`
  )
  record("Без входа файл недоступен", (await download(redId, { auth: false })).status === 401)

  const replaced = await upload(units["101"].id, blue)
  saved = await read()
  const blueId = saved["101"].photo_file_id
  record(
    "Замена: новое фото на месте старого, соседний офис не тронут",
    replaced.status === 200 &&
      blueId !== redId &&
      (await mainColor((await download(blueId)).bytes)) === "b" &&
      saved["102"].photo_file_id === greenId
  )
  record("Старое фото удалено", (await download(redId)).status === 404)

  const rejected = [
    ["PDF под видом JPG", Buffer.from("%PDF-1.7 test"), {}, 400],
    ["WebP", await flat("#fff", 50, 50).webp().toBuffer(), {}, 400],
    ["Оборванный JPG", (await flat("#777", 900, 900).jpeg().toBuffer()).subarray(0, 400), {}, 400],
    ["Пустой файл", Buffer.alloc(0), {}, 400],
    ["Больше 10 МБ", Buffer.concat([red, Buffer.alloc(10 * MB)]), {}, 413],
    ["Больше 10 МБ потоком", Buffer.concat([red, Buffer.alloc(12 * MB)]), { chunked: true }, 413],
  ]
  for (const [name, file, options, status] of rejected) {
    const answer = await upload(units["101"].id, file, options)
    record(`Отклонён: ${name}`, answer.status === status && Boolean(answer.data?.error), answer.data?.error)
  }
  record("После отказов прежнее фото на месте", (await read())["101"].photo_file_id === blueId)

  /* Шум почти не сжимается: получаем настоящий снимок чуть меньше лимита */
  const noise = { create: { width: 3200, height: 2400, channels: 3, background: "#888", noise: { type: "gaussian", mean: 128, sigma: 60 } } }
  const heavy = await sharp(noise).jpeg({ quality: 96 }).toBuffer()
  const heavyAnswer = await upload(units["103"].id, heavy)
  record(
    "Настоящее фото рядом с лимитом принято",
    heavy.length > 5 * MB && heavy.length <= 10 * MB && heavyAnswer.status === 200,
    `${(heavy.length / MB).toFixed(1)} МБ ${heavyAnswer.data?.error ?? ""}`
  )

  /* Телефон хранит вертикальный снимок лёжа и пишет поворот в метаданные */
  const portrait = await flat("#d01010", 1200, 800).withMetadata({ orientation: 6 }).jpeg().toBuffer()
  await upload(units["103"].id, portrait)
  const turned = await sharp((await download((await read())["103"].photo_file_id)).bytes).metadata()
  record(
    "Вертикальное фото с телефона повёрнуто, метаданные убраны",
    turned.width === 800 && turned.height === 1200 && !turned.exif && !turned.orientation,
    `${turned.width}x${turned.height}`
  )

  const race = await Promise.all([red, blue, red, blue].map((file) => upload(units["102"].id, file)))
  const winner = await download((await read())["102"].photo_file_id)
  record(
    "Одновременная замена: остаётся одно рабочее фото",
    race.every((answer) => answer.status === 200) && winner.status === 200
  )

  const revision = (await api(`/api/crm/buildings?id=${building.id}`)).data.building.revision
  await api("/api/crm/units", { method: "POST", body: { action: "archive", id: units["103"].id, revision } })
  record("Офис в архиве фото не принимает", (await upload(units["103"].id, red)).status === 404)
  record("Несуществующий офис", (await upload(999999999, red)).status === 404)
  record("Несуществующий файл", (await download(999999999)).status === 404)

  if (failed > 0) process.exitCode = 1
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
