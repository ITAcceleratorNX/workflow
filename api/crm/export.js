/**
 * Выгрузка лидов в CSV (раздел 14 ТЗ).
 * Принимает те же параметры фильтрации, что и список, — выгрузка всегда
 * повторяет то, что менеджер видит на главном экране.
 */

import { requireSession } from "../_lib/auth.js"
import { json, methodNotAllowed } from "../_lib/http.js"
import { csvFileName, leadsToCsv } from "../_lib/csv.js"
import { commentsByLead } from "../_lib/leadEvents.js"
import { listLeads } from "../_lib/leads.js"

export default async function handler(req, res) {
  if (!(await requireSession(req, res))) return
  if (req.method !== "GET") return methodNotAllowed(res, ["GET"])

  try {
    const { rows } = await listLeads(req.query ?? {}, { all: true })
    const comments = await commentsByLead(rows.map((lead) => lead.id))

    res.setHeader("Content-Type", "text/csv; charset=utf-8")
    res.setHeader("Content-Disposition", `attachment; filename="${csvFileName()}"`)
    res.setHeader("Cache-Control", "no-store")
    return res.status(200).send(leadsToCsv(rows.map((lead) => ({ ...lead, comments: comments.get(lead.id) ?? null }))))
  } catch (error) {
    console.error("Ошибка выгрузки CSV", error)
    return json(res, 500, { error: "Не удалось выгрузить лиды" })
  }
}
