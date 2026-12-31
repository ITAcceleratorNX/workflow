/** Договор в списках: в карточке арендатора. */
export interface ContractSummary {
  id: number
  number: string
  starts_on: string | null
  /** null - договор без срока. */
  ends_on: string | null
  ended: boolean
  /** Номера офисов. */
  offices: string[]
}

/** Площадь в сотых долях м². */
export interface ContractOffice {
  id: number
  name: string
  area: number
  building_id: number
  building_name: string
  floor_name: string
  block_label: string
  archived: boolean
  /** Арендатор договора занимает офис сейчас. */
  occupied: boolean
}

/** Либо файл, либо ссылка: второе поле пустое. */
export interface ContractDocument {
  id: number
  name: string
  url: string | null
  file_id: number | null
  /** Размер файла в байтах. */
  size: number | null
}

export interface Contract extends Omit<ContractSummary, "offices"> {
  /** Растёт при каждой правке: сервер не даст сохранить форму поверх чужих изменений. */
  revision: number
  tenant: { id: number; name: string }
  offices: ContractOffice[]
  documents: ContractDocument[]
}

/** Поля формы. Пустая дата означает «не указана». */
export interface ContractDraft {
  number: string
  starts_on: string
  ends_on: string
  unit_ids: number[]
}
