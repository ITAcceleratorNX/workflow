import { useState, type FormEvent, type ReactNode } from "react"
import { Loader2 } from "lucide-react"
import { AppSelect } from "../../components/ui/AppSelect"
import { Button } from "../../components/ui/button"
import { CrmError } from "../api"
import { LoginInput } from "../auth/LoginInput"
import { ROLE_OPTIONS } from "../auth/roles"
import { Field, TextInput } from "../components/fields"
import { INPUT_HEIGHT } from "../components/fieldStyles"
import { Sheet } from "../components/Sheet"
import type { StaffDraft, StaffUser } from "./api"

interface StaffFormProps {
  /** Без сотрудника форма добавляет нового. */
  user?: StaffUser
  /** Свою роль администратор не меняет: иначе CRM может остаться без администратора. */
  isSelf?: boolean
  onSubmit: (draft: StaffDraft) => Promise<void>
  onClose: () => void
  /** Действия с доступом под формой. */
  children?: ReactNode
}

/** Добавление и правка сотрудника. */
export function StaffForm({ user, isSelf, onSubmit, onClose, children }: StaffFormProps) {
  const [initial] = useState<StaffDraft>(() => ({
    name: user?.name ?? "",
    login: user?.login ?? "",
    role: user?.role ?? "staff",
  }))
  const [draft, setDraft] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")

  const dirty = JSON.stringify(draft) !== JSON.stringify(initial)
  const title = user ? "Сотрудник" : "Новый сотрудник"

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (saving) return

    setSaving(true)
    setError("")
    try {
      await onSubmit(draft)
    } catch (cause) {
      setError(cause instanceof CrmError ? cause.message : "Не удалось сохранить. Проверьте соединение и попробуйте снова")
      setSaving(false)
    }
  }

  return (
    <Sheet label={title} onDismiss={dirty || saving ? undefined : onClose}>
      <form noValidate onSubmit={(event) => void handleSubmit(event)}>
        <h2 className="mb-4 text-lg font-bold text-brand-900">{title}</h2>
        <div className="space-y-3">
          <Field label="Имя и фамилия" required hint="Под этим именем сотрудник стоит в заявках как ответственный">
            <TextInput value={draft.name} onChange={(name) => setDraft({ ...draft, name })} />
          </Field>
          <Field label="Логин" required hint="Латинские буквы и цифры, подойдёт рабочий email">
            <LoginInput value={draft.login} onChange={(login) => setDraft({ ...draft, login })} autoComplete="off" />
          </Field>
          <Field
            label="Роль"
            hint={
              isSelf
                ? "Свою роль изменить нельзя, это делает другой администратор"
                : "Администратор добавляет сотрудников и выдаёт пароли. Остальные права одинаковые"
            }
          >
            <AppSelect
              value={draft.role}
              onChange={(role) => setDraft({ ...draft, role: role as StaffDraft["role"] })}
              options={ROLE_OPTIONS}
              disabled={isSelf}
              className={INPUT_HEIGHT}
            />
          </Field>
        </div>

        {error && (
          <p role="alert" className="mt-3 text-[13px] font-medium text-rose-700">
            {error}
          </p>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>
            {user && !dirty ? "Закрыть" : "Отмена"}
          </Button>
          <Button type="submit" disabled={saving || (Boolean(user) && !dirty)}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {saving ? "Сохраняем" : user ? "Сохранить" : "Добавить"}
          </Button>
        </div>
      </form>
      {children}
    </Sheet>
  )
}
