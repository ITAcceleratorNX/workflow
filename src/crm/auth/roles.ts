import type { CrmUser } from "../api"

export const ROLE_LABELS: Record<CrmUser["role"], string> = { admin: "Администратор", staff: "Сотрудник" }

export const ROLE_OPTIONS = (["staff", "admin"] as const).map((value) => ({ value, label: ROLE_LABELS[value] }))
