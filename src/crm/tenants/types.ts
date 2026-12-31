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

/** Поля формы. Пустая строка означает «не указано». */
export interface TenantDraft {
  name: string
  bin: string
  contact_name: string
  phone: string
  email: string
  comment: string
}
