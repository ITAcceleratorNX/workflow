import { request } from "../api"
import type { Tenant, TenantDraft } from "./types"

const URL_TENANTS = "/api/crm/tenants"

const save = (method: "POST" | "PATCH", body: object) =>
  request<{ tenant: Tenant }>(URL_TENANTS, {
    method,
    body: JSON.stringify({ ...body, idempotency_key: crypto.randomUUID() }),
  }).then((data) => data.tenant)

export const fetchTenants = () => request<{ tenants: Tenant[] }>(URL_TENANTS).then((data) => data.tenants)

export const fetchTenant = (id: number) =>
  request<{ tenant: Tenant }>(`${URL_TENANTS}?id=${id}`).then((data) => data.tenant)

export const createTenant = (draft: TenantDraft) => save("POST", draft)

export const updateTenant = (id: number, revision: number, draft: TenantDraft) =>
  save("PATCH", { id, revision, ...draft })
