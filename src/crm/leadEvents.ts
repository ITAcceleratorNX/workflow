/** Записи ленты лида словами: что изменилось, что было и что стало. */

import { formatDate } from "./format"
import type { Lead, LeadEvent } from "./types"

export interface EventText {
  title: string
  before?: string
  after?: string
  /** Текст целиком: слова клиента или результат просмотра. */
  text?: string | null
}

const join = (parts: Array<string | null | false>) => parts.filter(Boolean).join(", ")

const day = (value: string | null) => value && formatDate(value)

type NextAction = Pick<Lead, "next_action" | "next_action_date" | "next_action_time">
const nextAction = (lead: NextAction) => join([lead.next_action, day(lead.next_action_date), lead.next_action_time])

type Viewing = Pick<Lead, "viewing_property" | "viewing_date" | "viewing_time">
const viewing = (lead: Viewing) => join([lead.viewing_property, day(lead.viewing_date), lead.viewing_time])

type Outcome = Pick<Lead, "outcome" | "reject_reason">
const outcome = (lead: Outcome) => join([lead.outcome, lead.reject_reason && `причина: ${lead.reject_reason}`])

export function describeEvent(event: Exclude<LeadEvent, { kind: "comment" }>): EventText {
  switch (event.kind) {
    case "created":
      return { title: "Новая заявка", after: event.data.source_label ?? undefined, text: event.data.form_comment }
    case "status":
      return { title: "Статус", before: event.data.before.status, after: event.data.after.status }
    case "processing":
      return { title: "Обработка", before: event.data.before.processing, after: event.data.after.processing }
    case "manager":
      return {
        title: "Ответственный",
        before: event.data.before.manager ?? "",
        after: event.data.after.manager ?? "не назначен",
      }
    case "next_action":
      return {
        title: "Следующее действие",
        before: nextAction(event.data.before),
        after: nextAction(event.data.after) || "не указано",
      }
    case "viewing": {
      const { before, after } = event.data
      const text = before.viewing_result === after.viewing_result ? null : after.viewing_result || "Результат удалён"
      return viewing(before) === viewing(after)
        ? { title: "Результат просмотра", text }
        : { title: "Просмотр", before: viewing(before), after: viewing(after) || "не указан", text }
    }
    case "outcome":
      return { title: "Итог", before: outcome(event.data.before), after: outcome(event.data.after) || "не указан" }
    case "archived":
      return { title: "Заявка перенесена в архив" }
    case "restored":
      return { title: "Заявка возвращена из архива" }
  }
}
