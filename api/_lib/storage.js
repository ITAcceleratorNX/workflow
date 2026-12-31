/**
 * Хранилище файлов CRM. Любой S3-совместимый сервер, у нас - deploy/storage.
 *
 * Переменные окружения:
 *   STORAGE_ENDPOINT   - адрес сервера, например http://127.0.0.1:9000
 *   STORAGE_BUCKET     - бакет с файлами CRM
 *   STORAGE_ACCESS_KEY - ключ доступа к этому бакету
 *   STORAGE_SECRET_KEY - секрет ключа
 *
 * Здесь только обмен байтами. Что за файл и кому принадлежит, знает files.js.
 */

import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3"

let client = null

const bucket = () => process.env.STORAGE_BUCKET || ""

export const isStorageConfigured = () =>
  Boolean(
    process.env.STORAGE_ENDPOINT &&
      bucket() &&
      process.env.STORAGE_ACCESS_KEY &&
      process.env.STORAGE_SECRET_KEY
  )

function s3() {
  if (client) return client

  client = new S3Client({
    endpoint: process.env.STORAGE_ENDPOINT,
    /* Свой сервер регион не использует, но подпись запроса его требует */
    region: "us-east-1",
    /* Бакет в пути, а не в имени хоста: у 127.0.0.1 поддоменов нет */
    forcePathStyle: true,
    credentials: {
      accessKeyId: process.env.STORAGE_ACCESS_KEY,
      secretAccessKey: process.env.STORAGE_SECRET_KEY,
    },
    maxAttempts: 2,
    /* Без лимитов недоступное хранилище держало бы запрос менеджера минутами */
    requestHandler: { connectionTimeout: 3000, requestTimeout: 20000 },
  })

  return client
}

export async function putObject(key, body, contentType) {
  await s3().send(
    new PutObjectCommand({ Bucket: bucket(), Key: key, Body: body, ContentType: contentType })
  )
}

/** Поток с содержимым или null, если такого файла нет. */
export async function getObject(key) {
  try {
    const { Body } = await s3().send(new GetObjectCommand({ Bucket: bucket(), Key: key }))
    return Body
  } catch (error) {
    if (error?.name === "NoSuchKey") return null
    throw error
  }
}

export async function deleteObject(key) {
  await s3().send(new DeleteObjectCommand({ Bucket: bucket(), Key: key }))
}
