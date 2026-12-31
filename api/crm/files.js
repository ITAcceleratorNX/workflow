/**
 * Файлы CRM. Доступны только после входа, как и остальные данные.
 *
 *   GET  ?id=       - содержимое файла
 *   POST ?unit_id=  - фото офиса; тело запроса - сам файл JPG или PNG
 */

import { pipeline } from "node:stream/promises"
import { prepareEstate, sendEstate, sendEstateError } from "../_lib/estateHttp.js"
import { openFile, replaceUnitPhoto } from "../_lib/files.js"
import { json } from "../_lib/http.js"
import { isStorageConfigured } from "../_lib/storage.js"

export default async function handler(req, res) {
  if (!prepareEstate(req, res, ["GET", "POST"])) return
  if (!isStorageConfigured()) {
    return json(res, 503, { error: "Хранилище файлов не настроено: не заданы переменные STORAGE_*" })
  }

  if (req.method === "POST") {
    return sendEstate(res, async () => ({ building: await replaceUnitPhoto(req.query?.unit_id, req) }))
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
  /* Содержимое под одним номером не меняется, а private не пускает файл в общие кеши */
  res.setHeader("Cache-Control", "private, max-age=31536000, immutable")

  try {
    await pipeline(file.body, res)
  } catch (error) {
    /* Менеджер закрыл страницу, не дождавшись файла, - это не сбой */
    if (error?.code !== "ERR_STREAM_PREMATURE_CLOSE") console.error("Ошибка отдачи файла", error)
  }
}
