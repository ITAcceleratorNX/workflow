import { useState, type FormEvent } from "react"
import { CircleCheck, Loader2 } from "lucide-react"
import { Button } from "../../components/ui/button"
import * as api from "../api"
import type { CrmUser } from "../api"
import { Field } from "../components/fields"
import { Sheet } from "../components/Sheet"
import { PasswordInput } from "./PasswordInput"
import { newPasswordProblem } from "./password"

const ROLE_LABELS: Record<CrmUser["role"], string> = { admin: "Администратор", staff: "Сотрудник" }

interface ProfileSheetProps {
  user: CrmUser
  onClose: () => void
  onSignOut: () => void
}

/** Кто вошёл и смена своего пароля. */
export function ProfileSheet({ user, onClose, onSignOut }: ProfileSheetProps) {
  const [current, setCurrent] = useState("")
  const [password, setPassword] = useState("")
  const [repeat, setRepeat] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [done, setDone] = useState(false)

  const dirty = !done && Boolean(current || password || repeat)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (saving) return
    const problem = current ? newPasswordProblem(password, repeat) : "Введите текущий пароль"
    if (problem) return setError(problem)

    setSaving(true)
    setError("")
    try {
      await api.changePassword(current, password)
      setDone(true)
    } catch (cause) {
      if (cause instanceof api.CrmError && cause.status === 401) return onSignOut()
      setError(cause instanceof api.CrmError ? cause.message : "Не удалось сменить пароль. Проверьте соединение")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet label="Мой профиль" onDismiss={dirty || saving ? undefined : onClose}>
      <h2 className="text-lg font-bold text-brand-900 [overflow-wrap:anywhere]">{user.name}</h2>
      <p className="mt-0.5 text-[13px] text-ink-muted [overflow-wrap:anywhere]">
        {ROLE_LABELS[user.role]} · логин {user.login}
      </p>

      {done ? (
        <>
          <p role="status" className="mt-5 flex gap-2 rounded-xl bg-emerald-50 px-3 py-3 text-[14px] text-emerald-900">
            <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            Пароль изменён. На других устройствах нужно войти заново.
          </p>
          <div className="mt-5 flex justify-end">
            <Button onClick={onClose}>Готово</Button>
          </div>
        </>
      ) : (
        <form noValidate className="mt-5 border-t border-brand-100 pt-4" onSubmit={(event) => void handleSubmit(event)}>
          <h3 className="mb-3 text-[15px] font-bold text-brand-900">Сменить пароль</h3>
          {/* Менеджер паролей должен понять, чей пароль обновить */}
          <input type="text" autoComplete="username" value={user.login} readOnly hidden />
          <div className="space-y-3">
            <Field label="Текущий пароль">
              <PasswordInput value={current} onChange={setCurrent} autoComplete="current-password" />
            </Field>
            <Field label="Новый пароль" hint="Не короче 10 символов">
              <PasswordInput value={password} onChange={setPassword} autoComplete="new-password" />
            </Field>
            <Field label="Новый пароль ещё раз">
              <PasswordInput value={repeat} onChange={setRepeat} autoComplete="new-password" />
            </Field>
          </div>

          {error && (
            <p role="alert" className="mt-3 text-[13px] font-medium text-rose-700">
              {error}
            </p>
          )}

          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" onClick={onClose} disabled={saving}>
              Закрыть
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {saving ? "Меняем" : "Сменить пароль"}
            </Button>
          </div>
        </form>
      )}
    </Sheet>
  )
}
