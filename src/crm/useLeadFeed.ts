import { useCallback, useEffect, useRef, useState } from "react"
import * as api from "./api"
import type { LeadEvent } from "./types"

const messageOf = (cause: unknown, fallback: string) => (cause instanceof api.CrmError ? cause.message : fallback)

/** Лента лида и неотправленный комментарий. У нового лида ленты ещё нет, есть только комментарий. */
export function useLeadFeed(leadId: number | null) {
  const [events, setEvents] = useState<LeadEvent[] | null>(null)
  const [loadError, setLoadError] = useState("")
  const [comment, setComment] = useState("")
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState("")
  /* Повтор после обрыва связи идёт с тем же ключом: сервер не запишет комментарий дважды */
  const attempt = useRef({ body: "", key: "" })

  const load = useCallback(async () => {
    if (leadId === null) return
    setLoadError("")
    try {
      setEvents(await api.fetchLeadEvents(leadId))
    } catch (cause) {
      setLoadError(messageOf(cause, "Не удалось загрузить историю. Проверьте соединение"))
    }
  }, [leadId])

  useEffect(() => {
    void load()
  }, [load])

  /** Возвращает false, если комментарий не отправился: его текст остаётся в поле. */
  async function send(): Promise<boolean> {
    const body = comment.trim()
    if (leadId === null || !body) return true
    if (attempt.current.body !== body) attempt.current = { body, key: crypto.randomUUID() }

    setSending(true)
    setSendError("")
    try {
      const event = await api.addLeadComment(leadId, body, attempt.current.key)
      setComment("")
      if (events) setEvents([...events, event])
      else void load()
      return true
    } catch (cause) {
      setSendError(messageOf(cause, "Комментарий не отправлен. Проверьте соединение и повторите"))
      return false
    } finally {
      setSending(false)
    }
  }

  return { events, loadError, load, comment, setComment, sending, sendError, send }
}

export type LeadFeed = ReturnType<typeof useLeadFeed>
