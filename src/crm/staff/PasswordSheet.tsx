import { useState } from "react"
import { Check, Copy } from "lucide-react"
import { Button } from "../../components/ui/button"
import { Sheet } from "../components/Sheet"
import type { IssuedPassword } from "./api"

/** Данные для входа. Окно закрывается только кнопкой: второй раз пароль не показать. */
export function PasswordSheet({ issued, onClose }: { issued: IssuedPassword; onClose: () => void }) {
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null)

  const address = `${window.location.origin}/crm`
  const { user, password } = issued

  async function copy() {
    try {
      await navigator.clipboard.writeText(`CRM TMK WorkFlow: ${address}\nЛогин: ${user.login}\nПароль: ${password}`)
      setCopied("yes")
    } catch {
      setCopied("failed")
    }
  }

  return (
    <Sheet label="Данные для входа">
      <h2 className="text-lg font-bold text-brand-900 [overflow-wrap:anywhere]">Данные для входа: {user.name}</h2>
      <p className="mt-1 text-[14px] leading-relaxed text-ink-muted">
        Передайте их сотруднику. Пароль показан один раз. Если закрыть окно и не записать его, придётся выдать новый.
      </p>

      <dl className="mt-4 space-y-3 rounded-2xl bg-brand-50 p-4">
        <Line label="Адрес">{address}</Line>
        <Line label="Логин">{user.login}</Line>
        <Line label="Пароль">{password}</Line>
      </dl>
      <p className="mt-3 text-[13px] text-ink-muted">Сотрудник может сменить пароль: имя в шапке CRM, «Сменить пароль».</p>

      {copied === "failed" && (
        <p role="alert" className="mt-3 text-[13px] font-medium text-rose-700">
          Не удалось скопировать. Выделите текст и скопируйте вручную.
        </p>
      )}

      <div className="mt-5 flex justify-end gap-2">
        <Button variant="outline" onClick={() => void copy()}>
          {copied === "yes" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          <span aria-live="polite">{copied === "yes" ? "Скопировано" : "Скопировать"}</span>
        </Button>
        <Button onClick={onClose}>Готово</Button>
      </div>
    </Sheet>
  )
}

function Line({ label, children }: { label: string; children: string }) {
  return (
    <div>
      <dt className="text-[12px] text-ink-muted">{label}</dt>
      <dd className="select-all text-[16px] font-semibold text-brand-900 [overflow-wrap:anywhere]">{children}</dd>
    </div>
  )
}
