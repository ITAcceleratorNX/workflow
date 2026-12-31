/**
 * Файлы CRM. Доступны только после входа, как и остальные данные.
 *
 *   GET  ?id=           - содержимое файла
 *   POST ?unit_id=      - фото офиса; тело запроса - сам файл JPG или PNG
 *   POST ?contract_id=  - документ договора; тело - PDF, имя файла в X-File-Name
 */

import { pipeline } from "node:stream/promises"
import { getContract } from "../_lib/contracts.js"
import { attachPdf } from "../_lib/documents.js"
import { prepareEstate, sendEstate, sendEstateError } from "../_lib/estateHttp.js"
import { openFile, replaceUnitPhoto } from "../_lib/files.js"
import { json } from "../_lib/http.js"
import { isStorageConfigured } from "../_lib/storage.js"

/** Кириллица и скобки в имени не должны ломать заголовок. */
const inlineName = (name) =>
  `inline; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16)}`)}`

export default async function handler(req, res) {
  if (!(await prepareEstate(req, res, ["GET", "POST"]))) return
  if (!isStorageConfigured()) {
    return json(res, 503, { error: "Хранилище файлов не настроено: не заданы переменные STORAGE_*" })
  }

  if (req.method === "POST") {
    return sendEstate(res, async () => {
      if (req.query?.contract_id) return { contract: await getContract(await attachPdf(req.query.contract_id, req)) }
      return { building: await replaceUnitPhoto(req.query?.unit_id, req) }
    })
  }

  let file
  try {
    file = await openFile(req.query?.id)
  } catch (error) {
    return sendEstateError(res, error)
  }

  res.setHeader("Content-Type", file.contentType)
  res.setHeader("Content-Length", file.size)
  res.setHeader("X-Content-Type-Options", "nosniff")
  if (file.name) {
    res.setHeader("Content-Disposition", inlineName(file.name))
    /* Договор не остаётся на диске компьютера и после выхода из CRM не откроется */
    res.setHeader("Cache-Control", "private, no-store")
  } else {
    /* Содержимое под одним номером не меняется, а private не пускает файл в общие кеши */
    res.setHeader("Cache-Control", "private, max-age=31536000, immutable")
  }

  try {
    await pipeline(file.body, res)
  } catch (error) {
    /* Менеджер закрыл страницу, не дождавшись файла, - это не сбой */
    if (error?.code !== "ERR_STREAM_PREMATURE_CLOSE") console.error("Ошибка отдачи файла", error)
  }
}
