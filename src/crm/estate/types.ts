/** Площади в ответах API — целые сотые доли м². */

export interface EstateBuildingCard {
  id: number
  catalog_key: string | null
  name: string
  address: string
  total_area: number
  rentable_area: number
  photo_url: string | null
  revision: number
  office_count: number
  allocated_area: number
  remainder_area: number
}

export interface UnitContract {
  id: number
  number: string
  ends_on: string | null
  ended: boolean
}

/** Действующая аренда офиса. */
export interface UnitLease {
  id: number
  tenant: { id: number; name: string }
  /** Договоры этого арендатора по этому офису, сначала самые поздние. */
  contracts: UnitContract[]
  /** Договоры были, но все закончились. Офис при этом остаётся занятым. */
  expired: boolean
}

export interface EstateUnit {
  id: number
  block_id: number
  floor_id: number
  building_id: number
  name: string
  area: number
  /** Номер файла с фото, см. fileUrl. */
  photo_file_id: number | null
  /** null - офис свободен. */
  lease: UnitLease | null
  created_at: string
  updated_at: string
  archived_at: string | null
  successors: Array<{ id: number; name: string; area: number; archived_at: string | null }>
}

export interface EstateBlock {
  id: number
  floor_id: number
  label: string
  area: number
  units: EstateUnit[]
  office_count: number
  allocated_area: number
  remainder_area: number
}

export interface EstateFloor {
  id: number
  building_id: number
  name: string
  rentable_area: number
  blocks: EstateBlock[]
  allocated_area: number
  remainder_area: number
  unallocated_block_area: number
}

export interface EstateBuilding extends EstateBuildingCard {
  floors: EstateFloor[]
  archived_units: EstateUnit[]
}

export interface BuildingDraft {
  name: string
  address: string
  total_area: string
  rentable_area: string
  catalog_key: string
  photo_url: string
}
