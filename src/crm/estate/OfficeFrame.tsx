import type { ReactNode } from "react"
import { Sheet } from "../components/Sheet"

interface OfficeFrameProps {
  label: string
  /** Узкий экран: карточка открывается поверх списка, а не рядом с ним. */
  overlay: boolean
  /** Закрытие по фону и Escape. Не передаётся, пока заполнена форма. */
  onDismiss?: () => void
  children: ReactNode
}

/** Место карточки офиса: колонка справа на компьютере, окно поверх списка на телефоне и планшете. */
export function OfficeFrame({ label, overlay, onDismiss, children }: OfficeFrameProps) {
  if (overlay) {
    return (
      <Sheet label={label} onDismiss={onDismiss}>
        {children}
      </Sheet>
    )
  }

  return (
    <aside
      aria-label={label}
      className="sticky top-[4.5rem] max-h-[calc(100vh-5.5rem)] self-start overflow-y-auto rounded-2xl border border-brand-100 bg-white p-4"
    >
      {children}
    </aside>
  )
}
