import { useEffect, useRef, type ReactNode } from "react"
import { createPortal } from "react-dom"

interface SheetProps {
  label: string
  /** Закрытие по фону и Escape. Не передаётся, пока заполнена форма. */
  onDismiss?: () => void
  children: ReactNode
}

/** Открытые окна, верхнее - последнее: форма договора открывается поверх карточки офиса. */
const openSheets: HTMLElement[] = []
let pageOverflow = ""

/**
 * Окно поверх страницы: снизу на телефоне, по центру на экранах шире.
 * Портал нужен, чтобы окно из закреплённой колонки не ушло под шапку.
 */
export function Sheet({ label, onDismiss, children }: SheetProps) {
  const sheetRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const sheet = sheetRef.current
    if (!sheet) return
    const opener = document.activeElement
    if (openSheets.length === 0) {
      pageOverflow = document.body.style.overflow
      document.body.style.overflow = "hidden"
    }
    openSheets.push(sheet)
    sheet.focus({ preventScroll: true })

    return () => {
      openSheets.splice(openSheets.indexOf(sheet), 1)
      /* Прокрутку возвращает последнее окно: при уходе со страницы они закрываются в любом порядке */
      if (openSheets.length === 0) document.body.style.overflow = pageOverflow
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true })
    }
  }, [])

  useEffect(() => {
    if (!onDismiss) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || openSheets.at(-1) !== sheetRef.current) return
      /* Одно нажатие закрывает одно окно */
      event.preventDefault()
      onDismiss()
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
