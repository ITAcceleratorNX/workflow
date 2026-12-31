import type { Tenant, TenantContact } from "./types"

const lower = (value: string) => value.toLocaleLowerCase("ru")

/** Цифры запроса, если это похоже на номер. По двум цифрам нашлись бы почти все. */
function digitsOf(query: string) {
  const digits = query.replace(/[\s()+-]/g, "")
  return /^\d{3,}$/.test(digits) ? digits : ""
}

function matchesContact(contact: TenantContact, query: string) {
  if (lower(contact.name).includes(lower(query))) return true

  const digits = digitsOf(query)
  const phone = contact.phone?.replace(/\D/g, "") ?? ""
  if (!digits || !phone) return false
  /* Номер ищут и как 8701..., и как +7701... */
  return phone.includes(digits) || (digits.startsWith("8") && phone.startsWith(`7${digits.slice(1)}`))
}

/** Ищет по названию, email и всем контактным лицам, а по цифрам ещё по БИН/ИИН. */
export function matchesTenant(tenant: Tenant, query: string) {
  const text = query.trim()
  if (!text) return true
  if ([tenant.name, tenant.email].some((value) => value && lower(value).includes(lower(text)))) return true

  const digits = digitsOf(text)
  if (digits && tenant.bin?.includes(digits)) return true
  return tenant.contacts.some((contact) => matchesContact(contact, text))
}

/** Кого показать в списке: найденное контактное лицо, иначе первое. */
export function listedContact(tenant: Tenant, query: string): TenantContact | undefined {
  const text = query.trim()
  return (text && tenant.contacts.find((contact) => matchesContact(contact, text))) || tenant.contacts[0]
}
