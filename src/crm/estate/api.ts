import { PHOTO_TOO_LARGE } from "@shared/photo.js"
import { CrmError } from "../api"
import type { BuildingDraft, EstateBuilding, EstateBuildingCard } from "./types"

async function request<T>(url: string, init?: RequestInit): Promise<T> {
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

const mutate = <T>(url: string, method: string, body: Record<string, unknown>) =>
  request<T>(url, {
    method,
    body: JSON.stringify({ ...body, idempotency_key: crypto.randomUUID() }),
  })

export const fetchBuildings = () =>
  request<{ buildings: EstateBuildingCard[] }>("/api/crm/buildings").then((data) => data.buildings)

export const fetchBuilding = (id: number) =>
  request<{ building: EstateBuilding }>(`/api/crm/buildings?id=${id}`).then((data) => data.building)

export const createBuilding = (draft: BuildingDraft) =>
  mutate<{ building: EstateBuilding }>("/api/crm/buildings", "POST", { ...draft })

export const updateBuilding = (id: number, revision: number, draft: BuildingDraft) =>
  mutate<{ building: EstateBuilding }>("/api/crm/buildings", "PATCH", { id, revision, ...draft })

export const createFloor = (
  buildingId: number,
  revision: number,
  draft: { name: string; rentable_area: string }
) => mutate<{ building: EstateBuilding }>("/api/crm/floors", "POST", { building_id: buildingId, revision, ...draft })

export const archiveFloor = (id: number, revision: number) =>
  mutate<{ building: EstateBuilding }>("/api/crm/floors", "POST", { action: "archive", id, revision })

export const createBlock = (
  floorId: number,
  revision: number,
  draft: { label: string; area: string }
) => mutate<{ building: EstateBuilding }>("/api/crm/blocks", "POST", { floor_id: floorId, revision, ...draft })

export const archiveBlock = (id: number, revision: number) =>
  mutate<{ building: EstateBuilding }>("/api/crm/blocks", "POST", { action: "archive", id, revision })

export const createUnits = (
  blockId: number,
  revision: number,
  payload: { whole_block?: boolean; name?: string; units?: Array<{ name: string; area: string }> }
) => mutate<{ building: EstateBuilding }>("/api/crm/units", "POST", { block_id: blockId, revision, ...payload })

export const updateUnit = (id: number, revision: number, draft: { name: string; area: string }) =>
  mutate<{ building: EstateBuilding }>("/api/crm/units", "PATCH", { id, revision, ...draft })

export const archiveUnit = (id: number, revision: number) =>
  mutate<{ building: EstateBuilding }>("/api/crm/units", "POST", { action: "archive", id, revision })

export const splitUnit = (id: number, revision: number, units: Array<{ name: string; area: string }>) =>
  mutate<{ building: EstateBuilding }>("/api/crm/units", "POST", { action: "split", id, revision, units })

export const assignTenant = (unitId: number, tenantId: number) =>
  mutate<{ building: EstateBuilding }>("/api/crm/leases", "POST", { unit_id: unitId, tenant_id: tenantId })

export const releaseUnit = (leaseId: number) =>
  mutate<{ building: EstateBuilding }>("/api/crm/leases", "POST", { action: "release", id: leaseId })

/** Адрес файла CRM. Открывается только с действующей сессией. */
export const fileUrl = (id: number) => `/api/crm/files?id=${id}`

export async function uploadUnitPhoto(id: number, file: File) {
  try {
    const { building } = await request<{ building: EstateBuilding }>(`/api/crm/files?unit_id=${id}`, {
      method: "POST",
      headers: { "Content-Type": file.type },
      body: file,
    })
    return building
  } catch (cause) {
    /* Обрыв сети приходит английским текстом браузера */
    if (!(cause instanceof CrmError)) {
      throw new Error("Не удалось загрузить фото. Проверьте соединение и попробуйте снова")
    }
    /* Слишком большой файл может отклонить nginx, а он отвечает не нашим текстом */
    if (cause.status === 413) throw new CrmError(PHOTO_TOO_LARGE, 413)
    throw cause
  }
}

export const mergeUnits = (ids: number[], revision: number, name: string) =>
  mutate<{ building: EstateBuilding }>("/api/crm/units", "POST", { action: "merge", ids, revision, name })
