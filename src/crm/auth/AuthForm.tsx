import { useState, type FormEvent, type ReactNode } from "react"
import { Loader2 } from "lucide-react"
import { Button } from "../../components/ui/button"

interface AuthFormProps {
  title: string
  note?: string
  submitLabel: string
  pendingLabel: string
  /** Чего не хватает до отправки. Пустая строка - всё заполнено. */
  problem: string
  onSubmit: () => Promise<void>
  footer: string
  children: ReactNode
}

/** Экран до входа в CRM: логотип, карточка с полями, ошибка и кнопка. */
export function AuthForm({ title, note, submitLabel, pendingLabel, problem, onSubmit, footer, children }: AuthFormProps) {
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (pending) return
    if (problem) return setError(problem)

    setPending(true)
    setError("")
    try {
      await onSubmit()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось войти")
      setPending(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-brand-50 to-brand-100 px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <img
            src="/logo-80.webp"
            srcSet="/logo-80.webp 1x, /logo-120.webp 2x"
            alt=""
            className="h-14 w-14 rounded-xl object-contain"
            width={56}
            height={56}
          />
          <p className="mt-4 text-2xl font-extrabold tracking-tight text-brand-900">
            TMK <span className="text-orange-500">WorkFlow</span>
          </p>
          <p className="mt-1 text-sm text-ink-muted">CRM продаж и управления арендой</p>
        </div>

        {/* noValidate: ошибки показываем своим текстом, а не подсказкой браузера */}
        <form noValidate onSubmit={(event) => void handleSubmit(event)} className="card-base p-6 shadow-float">
          <h1 className="text-lg font-bold text-brand-900">{title}</h1>
          {note && <p className="mt-1 text-[13px] leading-relaxed text-ink-muted">{note}</p>}
          <div className="mt-4 space-y-4">{children}</div>

          {error && (
            <p role="alert" className="mt-4 rounded-xl bg-rose-50 px-3 py-2 text-[13px] font-medium text-rose-700">
              {error}
            </p>
          )}

          <Button type="submit" size="lg" className="mt-5 w-full" disabled={pending}>
            {pending && <Loader2 className="h-4 w-4 animate-spin" />}
            {pending ? pendingLabel : submitLabel}
          </Button>
        </form>

        <p className="mt-6 text-center text-[12px] leading-relaxed text-ink-soft">{footer}</p>
      </div>
    </div>
  )
}
