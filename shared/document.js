/**
 * Правила для документов договора. Браузер проверяет файл до отправки,
 * сервер - после: лимит и тексты ошибок общие, чтобы ответы не расходились.
 */

export const DOCUMENT_MAX_BYTES = 20 * 1024 * 1024

export const DOCUMENT_TYPE = "application/pdf"

export const DOCUMENT_TOO_LARGE = "Файл больше 20 МБ. Уменьшите его или добавьте ссылкой"

export const DOCUMENT_WRONG_FORMAT = "Этот файл не подходит. Загрузите документ в формате PDF"
