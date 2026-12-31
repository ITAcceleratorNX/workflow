import type { ContractSummary } from "../contracts/types"

export interface Tenant {
  id: number
  name: string
  bin: string | null
  contact_name: string | null
  phone: string | null
  email: string | null
  comment: string | null
  /** Растёт при каждой правке: сервер не даст сохранить форму поверх чужих изменений. */
  revision: number
  created_at: string
  updated_at: string
}

/** Офис, который арендатор занимает сейчас. Площадь в сотых долях м². */
export interface TenantOffice {
  id: number
  name: string
  area: number
  building_id: number
  building_name: string
  floor_name: string
  block_label: string
  expired: boolean
}

export interface TenantDetails extends Tenant {
  offices: TenantOffice[]
  /** Сначала самые поздние. */
  contracts: ContractSummary[]
}

/** Поля формы. Пустая строка означает «не указано». */
export interface TenantDraft {
  name: string
  bin: string
  contact_name: string
  phone: string
  email: string
  comment: string
}
