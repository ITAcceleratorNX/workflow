/** Обращения к серверным функциям CRM. Ошибки приходят понятным текстом. */

import type { Lead, LeadDraft, LeadEvent, LeadsPage } from "./types"

class CrmError extends Error {
  /** 401 означает «сессия кончилась» — экран возвращает к форме входа. */
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = "CrmError"
    this.status = status
  }
}

export { CrmError }

export async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: init?.body ? { "Content-Type": "application/json", ...init?.headers } : init?.headers,
  })

  if (!response.ok) {
    let message = "Не удалось выполнить операцию"
    try {
      const data = (await response.json()) as { error?: string }
      if (data?.error) message = data.error
    } catch {
      /* тело ответа может быть пустым */
    }
    throw new CrmError(message, response.status)
  }

  return (await response.json()) as T
}

export interface CrmUser {
  id: number
  name: string
  login: string
  role: "admin" | "staff"
}

/** Кто вошёл. setup: сотрудников ещё нет, нужно создать первого администратора. */
export const fetchSession = () => request<{ user: CrmUser | null; setup: boolean }>("/api/crm/session")

const openSession = (body: object) =>
  request<{ user: CrmUser }>("/api/crm/session", { method: "POST", body: JSON.stringify(body) }).then(
    (data) => data.user
  )

export const login = (login: string, password: string) => openSession({ login, password })

export interface FirstAdminDraft {
  shared_password: string
  name: string
  login: string
  password: string
}

export const createFirstAdmin = (draft: FirstAdminDraft) => openSession({ action: "setup", ...draft })

export const changePassword = (currentPassword: string, password: string) =>
  request<{ ok: true }>("/api/crm/password", {
    method: "POST",
    body: JSON.stringify({ current_password: currentPassword, password }),
  })

export const logout = () => request<{ ok: true }>("/api/crm/session", { method: "DELETE" })

export const fetchLeads = (params: URLSearchParams) =>
  request<LeadsPage>(`/api/crm/leads?${params.toString()}`)

/** comment - первый комментарий, он сразу попадает в историю. */
export const createLead = (draft: Partial<LeadDraft> & { comment?: string }) =>
  request<{ lead: Lead }>("/api/crm/leads", { method: "POST", body: JSON.stringify(draft) }).then(
    (data) => data.lead
  )

export const saveLead = (id: number, draft: Partial<LeadDraft>) =>
  request<{ lead: Lead }>("/api/crm/leads", {
    method: "PATCH",
    body: JSON.stringify({ ...draft, id }),
  }).then((data) => data.lead)

export const archiveLead = (id: number, archived: boolean) =>
  request<{ lead: Lead }>("/api/crm/leads", {
    method: "PATCH",
    body: JSON.stringify({ id, archived }),
  }).then((data) => data.lead)

export const deleteLead = (id: number) =>
  request<{ ok: true }>(`/api/crm/leads?id=${id}`, { method: "DELETE" })

const URL_EVENTS = "/api/crm/lead-events"

export const fetchLeadEvents = (leadId: number) =>
  request<{ events: LeadEvent[] }>(`${URL_EVENTS}?lead_id=${leadId}`).then((data) => data.events)

export const addLeadComment = (leadId: number, body: string, key: string) =>
  request<{ event: LeadEvent }>(URL_EVENTS, {
    method: "POST",
    body: JSON.stringify({ lead_id: leadId, body, idempotency_key: key }),
  }).then((data) => data.event)

/**
 * Выгрузка CSV. Файл забираем через fetch, а не переходом по ссылке:
 * так ошибка приходит текстом, а не пустой вкладкой.
 */
export async function exportCsv(params: URLSearchParams): Promise<void> {
  const response = await fetch(`/api/crm/export?${params.toString()}`)

  if (!response.ok) {
    let message = "Не удалось выгрузить лиды"
    try {
      const data = (await response.json()) as { error?: string }
      if (data?.error) message = data.error
    } catch {
      /* сервер мог ответить не JSON */
    }
    throw new CrmError(message, response.status)
  }

  const blob = await response.blob()
  const name =
    /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") ?? "")?.[1] ?? "leads.csv"

  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = name
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
