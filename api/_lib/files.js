/**
 * Файлы CRM: приём, проверка, запись о файле в базе и сам файл в хранилище.
 *
 * Адрес файла - его номер в pm_files. При замене появляется новый номер,
 * поэтому браузер не покажет старое фото из кеша.
 */

import crypto from "node:crypto"
import sharp from "sharp"
import { db, ensureSchema } from "./db.js"
import { EstateError, getBuilding, requireId } from "./estate.js"
import { deleteObject, getObject, putObject } from "./storage.js"
import { PHOTO_MAX_BYTES, PHOTO_TOO_LARGE, PHOTO_WRONG_FORMAT } from "../../shared/photo.js"

const PHOTO_MAX_SIDE = 1600
/* Маленький по весу файл может распаковаться в гигабайты: ограничиваем и пиксели */
const PHOTO_MAX_PIXELS = 100_000_000

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const JPEG_SIGNATURE = Buffer.from([0xff, 0xd8, 0xff])

const startsWith = (buffer, signature) => buffer.subarray(0, signature.length).equals(signature)

/** Недоступное хранилище - понятный ответ менеджеру и подробности в лог. */
export async function withStorage(work) {
  try {
    return await work()
  } catch (error) {
    console.error("Ошибка хранилища файлов", error)
    throw new EstateError("Хранилище файлов недоступно. Попробуйте позже", 503)
  }
}

/** Лишний файл в хранилище никому не мешает, поэтому сбой удаления не ошибка для менеджера. */
export async function discard(key) {
  try {
    await deleteObject(key)
  } catch (error) {
    console.error(`Не удалось удалить файл ${key}`, error)
  }
}

/**
 * Тело запроса целиком, но не больше лимита. Остаток слишком большого файла
 * дочитываем впустую: оборванное соединение браузер показал бы как сбой сети,
 * а не как наше сообщение о размере.
 */
export function readUpload(req, maxBytes, tooLargeMessage) {
  return new Promise((resolve, reject) => {
    const tooLarge = () => new EstateError(tooLargeMessage, 413)
    const aborted = () => new EstateError("Загрузка прервана")

    if (Number(req.headers["content-length"]) > maxBytes) return reject(tooLarge())
    /* Тело уже разобрано как JSON: файла в запросе нет */
    if (req.readableEnded) return resolve(Buffer.alloc(0))
    /* Менеджер ушёл со страницы раньше, чем мы начали читать: событий уже не будет */
    if (req.destroyed) return reject(aborted())

    let chunks = []
    let size = 0

    req.on("data", (chunk) => {
      size += chunk.length
      if (size > maxBytes) {
        chunks = []
        reject(tooLarge())
        return
      }
      chunks.push(chunk)
    })
    req.on("end", () => resolve(Buffer.concat(chunks)))
    req.on("error", () => reject(aborted()))
    req.on("close", () => reject(aborted()))
  })
}

/**
 * Проверяет фото по содержимому, а не по расширению, и готовит его к показу:
 * поворот по данным камеры, до 1600 px, WebP. Координаты съёмки и прочие
 * метаданные при этом не сохраняются.
 */
async function preparePhoto(source) {
  if (source.length === 0) throw new EstateError("Выберите файл с фото")
  if (!startsWith(source, JPEG_SIGNATURE) && !startsWith(source, PNG_SIGNATURE)) {
    throw new EstateError(PHOTO_WRONG_FORMAT)
  }

  try {
    return await sharp(source, { limitInputPixels: PHOTO_MAX_PIXELS })
      .autoOrient()
      .resize({
        width: PHOTO_MAX_SIDE,
        height: PHOTO_MAX_SIDE,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 82 })
      .toBuffer()
  } catch (error) {
    if (/pixel limit/i.test(error?.message ?? "")) {
      throw new EstateError("У фото слишком большое разрешение. Уменьшите его и загрузите снова")
    }
    throw new EstateError("Не удалось открыть фото: файл повреждён. Выберите другой файл")
  }
}

/** Ставит офису новое фото на место старого и возвращает карточку бизнес-центра. */
export async function replaceUnitPhoto(unitIdInput, req) {
  const unitId = requireId(unitIdInput, "офис")

  await ensureSchema()
  const sql = db()

  const [found] = await sql`SELECT id FROM pm_units WHERE id = ${unitId} AND archived_at IS NULL`
  if (!found) throw new EstateError("Офис не найден", 404)

  const source = await readUpload(req, PHOTO_MAX_BYTES, PHOTO_TOO_LARGE)
  const photo = await preparePhoto(source)
  const key = `units/${unitId}/${crypto.randomUUID()}.webp`

  await withStorage(() => putObject(key, photo, "image/webp"))

  let result
  try {
    result = await sql.begin(async (tx) => {
      /* Офис могли разделить или убрать в архив, пока файл загружался */
      const [unit] = await tx`SELECT * FROM pm_units WHERE id = ${unitId} FOR UPDATE`
      if (!unit || unit.archived_at) throw new EstateError("Офис не найден", 404)

      const [file] = await tx`
        INSERT INTO pm_files (kind, object_key, content_type, size_bytes)
        VALUES ('unit_photo', ${key}, 'image/webp', ${photo.length})
        RETURNING id
      `
      await tx`
        UPDATE pm_units SET photo_file_id = ${file.id}, updated_at = now() WHERE id = ${unitId}
      `

      let previousKey = null
      if (unit.photo_file_id) {
        const [previous] = await tx`
          DELETE FROM pm_files WHERE id = ${unit.photo_file_id} RETURNING object_key
        `
        previousKey = previous?.object_key ?? null
      }
      return { buildingId: Number(unit.building_id), previousKey }
    })
  } catch (error) {
    await discard(key)
    throw error
  }

  /* Старый файл убираем последним: при любом сбое выше у офиса остаётся прежнее фото */
  if (result.previousKey) await discard(result.previousKey)

  return getBuilding(result.buildingId)
}

/** Описание файла и поток с содержимым. */
export async function openFile(idInput) {
  const id = requireId(idInput, "файл")

  await ensureSchema()
  const [file] = await db()`
    SELECT f.*, d.name FROM pm_files f LEFT JOIN pm_contract_documents d ON d.file_id = f.id WHERE f.id = ${id}
  `
  if (!file) throw new EstateError("Файл не найден", 404)

  const body = await withStorage(() => getObject(file.object_key))
  if (!body) throw new EstateError("Файл не найден", 404)

  return {
    body,
    contentType: file.content_type,
    size: Number(file.size_bytes),
    /** Имя есть только у документов договора. */
    name: file.name,
  }
}
