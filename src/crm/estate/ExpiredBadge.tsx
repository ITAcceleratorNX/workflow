import { cn } from "../../lib/utils"

/** Договор закончился, но офис занят, пока его не освободит менеджер. */
export function ExpiredBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-block rounded-full bg-amber-100 px-2.5 py-1 text-[12px] font-semibold text-amber-900",
        className
      )}
    >
      Срок договора истёк
    </span>
  )
}
