import { request } from "../api"
import type { ContactDraft, Tenant, TenantDetails, TenantDraft } from "./types"

const URL_TENANTS = "/api/crm/tenants"

const save = (method: "POST" | "PATCH", body: object) =>
  request<{ tenant: TenantDetails }>(URL_TENANTS, {
    method,
    body: JSON.stringify({ ...body, idempotency_key: crypto.randomUUID() }),
  }).then((data) => data.tenant)

export const fetchTenants = () => request<{ tenants: Tenant[] }>(URL_TENANTS).then((data) => data.tenants)

export const fetchTenant = (id: number) =>
  request<{ tenant: TenantDetails }>(`${URL_TENANTS}?id=${id}`).then((data) => data.tenant)

export const createTenant = (draft: TenantDraft) => save("POST", draft)

export const updateTenant = (id: number, revision: number, draft: TenantDraft) =>
  save("PATCH", { id, revision, ...draft })

export const addContact = (tenantId: number, draft: ContactDraft) =>
  save("POST", { action: "add_contact", tenant_id: tenantId, ...draft })

export const updateContact = (id: number, revision: number, draft: ContactDraft) =>
  save("POST", { action: "update_contact", id, revision, ...draft })

export const deleteContact = (id: number) => save("POST", { action: "delete_contact", id })
