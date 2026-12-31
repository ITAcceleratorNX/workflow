/** Документы договора: PDF в нашем хранилище или ссылка на внешний сервис. */

import crypto from "node:crypto"
import { db, ensureSchema } from "./db.js"
import { EstateError, readText, requireId } from "./estate.js"
import { discard, readUpload, withStorage } from "./files.js"
import { putObject } from "./storage.js"
import {
  DOCUMENT_MAX_BYTES,
  DOCUMENT_TOO_LARGE,
  DOCUMENT_TYPE,
  DOCUMENT_WRONG_FORMAT,
} from "../../shared/document.js"

const NAME_MAX = 200

/** Имя приходит в заголовке, а не в адресе: адреса запросов остаются в логах nginx. */
function readFileName(header) {
  let name = ""
  try {
    name = decodeURIComponent(String(header ?? ""))
  } catch {
    /* Испорченный заголовок - не повод терять документ */
  }
  name = name.replace(/[\u0000-\u001f\u007f]/g, "").trim()
  if (name.length > NAME_MAX) name = `${name.slice(0, NAME_MAX - 4)}.pdf`
  return name || "Договор.pdf"
}

/** Открывать такую ссылку будет менеджер, поэтому только обычные адреса сайтов. */
function readUrl(value) {
  const text = readText(value, "Ссылка", 2000)
  if (!text) throw new EstateError("Укажите ссылку")

  let url = null
  try {
    url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(text) ? text : `https://${text}`)
  } catch {
    /* Ниже общий ответ */
  }
  const valid =
    url && ["http:", "https:"].includes(url.protocol) && url.hostname.includes(".") && !url.username && !url.password
  if (!valid) throw new EstateError("Проверьте ссылку. Она должна начинаться с https:// и вести на страницу документа")
  return url
}

/** Договор могли удалить, пока менеджер добавлял документ. */
async function lockContract(tx, contractId) {
  const [contract] = await tx`SELECT id FROM pm_contracts WHERE id = ${contractId} FOR UPDATE`
  if (!contract) throw new EstateError("Договор не найден", 404)
}

/** Сохраняет PDF из тела запроса. Возвращает номер договора. */
export async function attachPdf(contractIdInput, req) {
  const contractId = requireId(contractIdInput, "договор")

  await ensureSchema()
  const sql = db()
  const [found] = await sql`SELECT id FROM pm_contracts WHERE id = ${contractId}`
  if (!found) throw new EstateError("Договор не найден", 404)

  const pdf = await readUpload(req, DOCUMENT_MAX_BYTES, DOCUMENT_TOO_LARGE)
  if (pdf.length === 0) throw new EstateError("Файл пустой. Выберите другой")
  /* Перед подписью бывают служебные байты, программы просмотра ищут её в первом килобайте */
  if (!pdf.subarray(0, 1024).includes("%PDF-")) throw new EstateError(DOCUMENT_WRONG_FORMAT)

  const name = readFileName(req.headers["x-file-name"])
  const key = `contracts/${contractId}/${crypto.randomUUID()}.pdf`
  await withStorage(() => putObject(key, pdf, DOCUMENT_TYPE))

  try {
    await sql.begin(async (tx) => {
      await lockContract(tx, contractId)
      const [file] = await tx`
        INSERT INTO pm_files (kind, object_key, content_type, size_bytes)
        VALUES ('contract', ${key}, ${DOCUMENT_TYPE}, ${pdf.length})
        RETURNING id
      `
      await tx`
        INSERT INTO pm_contract_documents (contract_id, name, file_id) VALUES (${contractId}, ${name}, ${file.id})
      `
    })
  } catch (error) {
    await discard(key)
    throw error
  }
  return contractId
}

/** Возвращает номер договора. Без названия документ подписан адресом сайта. */
export async function attachLink(input) {
  const contractId = requireId(input.contract_id, "договор")
  const url = readUrl(input.url)
  const name = readText(input.name, "Название", NAME_MAX) ?? url.hostname

  await ensureSchema()
  await db().begin(async (tx) => {
    await lockContract(tx, contractId)
    await tx`INSERT INTO pm_contract_documents (contract_id, name, url) VALUES (${contractId}, ${name}, ${url.href})`
  })
  return contractId
}

/** Возвращает номер договора. Файл удаляется из хранилища, по ссылке ничего не меняется. */
export async function deleteDocument(input) {
  const id = requireId(input.id, "документ")

  await ensureSchema()
  const { contractId, file } = await db().begin(async (tx) => {
    const [document] = await tx`DELETE FROM pm_contract_documents WHERE id = ${id} RETURNING contract_id, file_id`
    if (!document) throw new EstateError("Документ уже удалён", 404)
    const [removed] = document.file_id
      ? await tx`DELETE FROM pm_files WHERE id = ${document.file_id} RETURNING object_key`
      : []
    return { contractId: Number(document.contract_id), file: removed }
  })

  if (file) await discard(file.object_key)
  return contractId
}
