import { formatDate } from "../format"

/** Срок договора словами: «с 01.12.2025 по 30.11.2026». */
export function periodText({ starts_on, ends_on }: { starts_on: string | null; ends_on: string | null }) {
  if (starts_on && ends_on) return `с ${formatDate(starts_on)} по ${formatDate(ends_on)}`
  if (ends_on) return `до ${formatDate(ends_on)}`
  if (starts_on) return `с ${formatDate(starts_on)}, без срока`
  return "без срока"
}
