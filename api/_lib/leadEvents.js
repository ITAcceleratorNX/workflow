/**
 * История лида: ключевые события и комментарии с автором и временем.
 *
 * Событие пишется в той же транзакции, что и сама правка, поэтому история не
 * расходится с заявкой. Исправить или удалить запись нельзя.
 */

import { COMMENT_MAX, LEAD_EVENT_FIELDS } from "../../shared/crm.js"
import { db, ensureSchema } from "./db.js"
import { EstateError, readText, requireId } from "./estate.js"

export const readComment = (value) => readText(value, "Комментарий", COMMENT_MAX)

/** author - сотрудник или null, если заявка пришла с сайта. */
export async function recordEvents(tx, leadId, author, events) {
  for (const { kind, body = null, data = {} } of events) {
    await tx`
      INSERT INTO crm_lead_events (lead_id, kind, author_id, body, data)
      VALUES (${leadId}, ${kind}, ${author?.id ?? null}, ${body}, ${tx.json(data)})
    `
  }
}

/** Начало истории. Комментарий клиента хранится здесь в том виде, в каком пришёл. */
export const createdEvent = ({ source, source_label, form_comment }) => ({
  kind: "created",
  data: { source, source_label, form_comment },
})

const pick = (lead, fields) => Object.fromEntries(fields.map((name) => [name, lead[name]]))

/** Сравнивает строку заявки до и после правки. Поля одного события хранятся вместе. */
export function changeEvents(before, after) {
  return Object.entries(LEAD_EVENT_FIELDS)
    .filter(([, fields]) => fields.some((name) => before[name] !== after[name]))
    .map(([kind, fields]) => ({ kind, data: { before: pick(before, fields), after: pick(after, fields) } }))
}

const toEvent = (row) => ({
  id: Number(row.id),
  kind: row.kind,
  author: row.author,
  body: row.body,
  data: row.data,
  created_at: row.created_at,
})

/** Вся лента лида, от заявки к последним записям. */
export async function listLeadEvents(leadIdInput) {
  const leadId = requireId(leadIdInput, "лид")

  await ensureSchema()
  const rows = await db()`
    SELECT e.*, u.name AS author
    FROM crm_lead_events e
    LEFT JOIN crm_users u ON u.id = e.author_id
    WHERE e.lead_id = ${leadId}
    ORDER BY e.created_at, e.id
  `
  /* Лента начинается с самой заявки, поэтому пустой она бывает только у удалённого лида */
  if (rows.length === 0) throw new EstateError("Лид не найден", 404)
  return rows.map(toEvent)
}

/** Возвращает номер записи, а не текст: ответ операции остаётся в pm_idempotency и после удаления лида. */
export async function addComment(author, input) {
  const leadId = requireId(input.lead_id, "лид")
  const body = readComment(input.body)
  if (!body) throw new EstateError("Напишите комментарий")

  await ensureSchema()
  return db().begin(async (tx) => {
    const [lead] = await tx`UPDATE crm_leads SET updated_at = now() WHERE id = ${leadId} RETURNING id`
    if (!lead) throw new EstateError("Лид не найден", 404)

    const [row] = await tx`
      INSERT INTO crm_lead_events (lead_id, kind, author_id, body)
      VALUES (${leadId}, 'comment', ${author.id}, ${body})
      RETURNING id
    `
    return Number(row.id)
  })
}

export async function getLeadEvent(id) {
  await ensureSchema()
  const [row] = await db()`
    SELECT e.*, u.name AS author
    FROM crm_lead_events e
    LEFT JOIN crm_users u ON u.id = e.author_id
    WHERE e.id = ${id}
  `
  if (!row) throw new EstateError("Лид не найден", 404)
  return toEvent(row)
}

/** Комментарии для выгрузки: номер лида -> записи по порядку. */
export async function commentsByLead(leadIds) {
  const comments = new Map()
  if (leadIds.length === 0) return comments

  await ensureSchema()
  const sql = db()
  const rows = await sql`
    SELECT e.lead_id, e.body, e.created_at, u.name AS author
    FROM crm_lead_events e
    LEFT JOIN crm_users u ON u.id = e.author_id
    WHERE e.kind = 'comment' AND e.lead_id = ANY(${leadIds}::bigint[])
    ORDER BY e.created_at, e.id
  `
  for (const row of rows) {
    const list = comments.get(row.lead_id) ?? []
    list.push(row)
    comments.set(row.lead_id, list)
  }
  return comments
}

/** Имя сотрудника исправили: в событиях о смене ответственного оно тоже меняется. */
export async function renameInEvents(tx, before, after) {
  await tx`
    UPDATE crm_lead_events SET data = jsonb_set(data, '{before,manager}', to_jsonb(${after}::text))
    WHERE kind = 'manager' AND data->'before'->>'manager' = ${before}
  `
  await tx`
    UPDATE crm_lead_events SET data = jsonb_set(data, '{after,manager}', to_jsonb(${after}::text))
    WHERE kind = 'manager' AND data->'after'->>'manager' = ${before}
  `
}
