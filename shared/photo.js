/**
 * Правила для фото офиса. Браузер проверяет файл до отправки, сервер - после:
 * лимит и тексты ошибок общие, чтобы ответы не расходились.
 */

export const PHOTO_MAX_BYTES = 10 * 1024 * 1024

export const PHOTO_TYPES = ["image/jpeg", "image/png"]

export const PHOTO_TOO_LARGE = "Фото больше 10 МБ. Выберите файл меньшего размера"

export const PHOTO_WRONG_FORMAT = "Этот файл не подходит. Загрузите фото в формате JPG или PNG"
