import { useEffect, useRef, type ReactNode } from "react"
import { createPortal } from "react-dom"

interface SheetProps {
  label: string
  /** Закрытие по фону и Escape. Не передаётся, пока заполнена форма. */
  onDismiss?: () => void
  children: ReactNode
}

/**
 * Окно поверх страницы: снизу на телефоне, по центру на экранах шире.
 * Портал нужен, чтобы окно из закреплённой колонки не ушло под шапку.
 */
export function Sheet({ label, onDismiss, children }: SheetProps) {
  const sheetRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const opener = document.activeElement
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    sheetRef.current?.focus({ preventScroll: true })

    return () => {
      document.body.style.overflow = previousOverflow
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true })
    }
  }, [])

  useEffect(() => {
    if (!onDismiss) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onDismiss()
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [onDismiss])

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-brand-900/50 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onDismiss?.()
      }}
    >
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className="max-h-[92dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-3xl bg-white p-4 pb-6 shadow-float focus:outline-none sm:rounded-3xl sm:p-6"
      >
        {children}
      </div>
    </div>,
    document.body
  )
}
