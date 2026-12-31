import type { ContractSummary } from "../contracts/types"

export interface TenantContact {
  id: number
  name: string
  position: string | null
  /** Пуст только у контактов, перенесённых из старой карточки без телефона. */
  phone: string | null
  revision: number
}

export interface Tenant {
  id: number
  name: string
  bin: string | null
  email: string | null
  comment: string | null
  /** В порядке добавления. */
  contacts: TenantContact[]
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

export interface ContactDraft {
  name: string
  position: string
  phone: string
}

/** Поля формы. Пустая строка означает «не указано». */
export interface TenantDraft {
  name: string
  bin: string
  email: string
  comment: string
  /** Первое контактное лицо, только при создании. Остальные добавляют в карточке. */
  contact?: ContactDraft
}
