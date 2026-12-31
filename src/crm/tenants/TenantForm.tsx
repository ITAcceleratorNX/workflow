import { useState, type FormEvent } from "react"
import { Loader2 } from "lucide-react"
import { Button } from "../../components/ui/button"
import { CrmError } from "../api"
import { Field, TextArea, TextInput } from "../components/fields"
import { Sheet } from "../components/Sheet"
import { ContactFields } from "./ContactForm"
import type { ContactDraft, Tenant, TenantDraft } from "./types"

interface TenantFormProps {
  /** Без арендатора форма создаёт нового. */
  tenant?: Tenant
  onSubmit: (draft: TenantDraft) => Promise<void>
  onClose: () => void
}

const draftFrom = (tenant?: Tenant): TenantDraft => ({
  name: tenant?.name ?? "",
  bin: tenant?.bin ?? "",
  email: tenant?.email ?? "",
  comment: tenant?.comment ?? "",
})

const NO_CONTACT: ContactDraft = { name: "", position: "", phone: "" }
const isFilled = (contact: ContactDraft) => Object.values(contact).some((value) => value.trim())

/** Создание и правка арендатора. */
export function TenantForm({ tenant, onSubmit, onClose }: TenantFormProps) {
  const [initial] = useState(() => draftFrom(tenant))
  const [draft, setDraft] = useState(initial)
  const [contact, setContact] = useState(NO_CONTACT)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")

  const dirty = JSON.stringify(draft) !== JSON.stringify(initial) || isFilled(contact)
  const title = tenant ? "Изменить арендатора" : "Новый арендатор"

  const set = (key: Exclude<keyof TenantDraft, "contact">) => (value: string) => setDraft((current) => ({ ...current, [key]: value }))

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (saving) return
    if (!draft.name.trim()) return setError("Укажите название или имя арендатора")

    setSaving(true)
    setError("")
    try {
      await onSubmit(isFilled(contact) ? { ...draft, contact } : draft)
    } catch (cause) {
      setError(cause instanceof CrmError ? cause.message : "Не удалось сохранить. Проверьте соединение и попробуйте снова")
      setSaving(false)
    }
  }

  return (
    <Sheet label={title} onDismiss={dirty || saving ? undefined : onClose}>
      {/* noValidate: ошибки показываем своим текстом, а не подсказкой браузера */}
      <form noValidate onSubmit={(event) => void handleSubmit(event)}>
        <h2 className="text-lg font-bold text-brand-900">{title}</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field label="Название или имя" required className="sm:col-span-2">
            <TextInput value={draft.name} onChange={set("name")} placeholder="ТОО «Компания» или ФИО" />
          </Field>
          <Field label="БИН/ИИН">
            <TextInput value={draft.bin} onChange={set("bin")} placeholder="12 цифр" />
          </Field>
          <Field label="Email">
            <TextInput type="email" value={draft.email} onChange={set("email")} />
          </Field>
          <Field label="Комментарий" className="sm:col-span-2">
            <TextArea value={draft.comment} onChange={set("comment")} />
          </Field>
        </div>

        {/* У существующего арендатора контактные лица правят прямо в карточке */}
        {!tenant && (
          <fieldset className="mt-5 border-t border-brand-100 pt-4">
            <legend className="sr-only">Контактное лицо</legend>
            <p className="text-[15px] font-bold text-brand-900">Контактное лицо</p>
            <p className="mb-3 text-[13px] text-ink-muted">Можно заполнить позже. Остальных добавите в карточке.</p>
            <ContactFields value={contact} onChange={setContact} />
          </fieldset>
        )}

        {error && (
          <p role="alert" className="mt-3 text-[13px] font-medium text-rose-700">
            {error}
          </p>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Отмена
          </Button>
          <Button type="submit" disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {saving ? "Сохраняем" : tenant ? "Сохранить" : "Создать"}
          </Button>
        </div>
      </form>
    </Sheet>
  )
}
