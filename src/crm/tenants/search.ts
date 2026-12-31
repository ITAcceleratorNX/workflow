import type { Tenant } from "./types"

const lower = (value: string) => value.toLocaleLowerCase("ru")

/** Ищет по названию, контакту и email, а по цифрам ещё по БИН/ИИН и телефону. */
export function matchesTenant(tenant: Tenant, query: string) {
  const text = lower(query.trim())
  if (!text) return true
  if ([tenant.name, tenant.contact_name, tenant.email].some((value) => value && lower(value).includes(text))) return true

  const digits = text.replace(/[\s()+-]/g, "")
  if (!/^\d{3,}$/.test(digits)) return false
  if (tenant.bin?.includes(digits)) return true

  const phone = tenant.phone?.replace(/\D/g, "") ?? ""
  /* Номер ищут и как 8701..., и как +7701... */
  return phone.includes(digits) || (digits.startsWith("8") && phone.startsWith(`7${digits.slice(1)}`))
}
