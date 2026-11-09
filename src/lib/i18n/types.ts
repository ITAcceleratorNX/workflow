export type Locale = "ru" | "kk" | "en"

export const LOCALES: Locale[] = ["ru", "kk", "en"]

export const LOCALE_LABELS: Record<Locale, string> = {
  ru: "RU",
  kk: "KZ",
  en: "EN",
}

export const LOCALE_OG: Record<Locale, string> = {
  ru: "ru_RU",
  kk: "kk_KZ",
  en: "en_US",
}

export const DEFAULT_LOCALE: Locale = "ru"
export const LOCALE_STORAGE_KEY = "tmk_locale"

export function isLocale(value: unknown): value is Locale {
  return value === "ru" || value === "kk" || value === "en"
}
