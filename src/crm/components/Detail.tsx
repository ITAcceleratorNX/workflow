import type { ReactNode } from "react"
import { cn } from "../../lib/utils"

/** Строка карточки: подпись и значение. Пустое значение видно как «Не указано». */
export function Detail({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="text-[12px] text-ink-soft">{label}</dt>
      <dd className={cn("mt-0.5 break-words text-[15px]", children ? "font-medium text-brand-900" : "text-ink-soft")}>
        {children || "Не указано"}
      </dd>
    </div>
  )
}
