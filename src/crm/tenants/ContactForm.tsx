import { useState, type FormEvent } from "react"
import { Loader2 } from "lucide-react"
import { Button } from "../../components/ui/button"
import { CrmError } from "../api"
import { Field, TextInput } from "../components/fields"
import { Sheet } from "../components/Sheet"
import type { ContactDraft, TenantContact } from "./types"

/** Поля контактного лица. Общие для своей формы и для формы нового арендатора. */
export function ContactFields({
  value,
  required,
  onChange,
}: {
  value: ContactDraft
  required?: boolean
  onChange: (value: ContactDraft) => void
}) {
  const set = (key: keyof ContactDraft) => (text: string) => onChange({ ...value, [key]: text })

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Имя" required={required} className="sm:col-span-2">
        <TextInput value={value.name} onChange={set("name")} placeholder="Фамилия и имя" />
      </Field>
      <Field label="Должность">
        <TextInput value={value.position} onChange={set("position")} placeholder="Например, бухгалтер" />
      </Field>
      <Field label="Телефон" required={required}>
        <TextInput type="tel" value={value.phone} onChange={set("phone")} placeholder="+7 701 000-00-00" />
      </Field>
    </div>
  )
}

interface ContactFormProps {
  /** Без контакта форма добавляет нового. */
  contact?: TenantContact
  onSubmit: (draft: ContactDraft) => Promise<void>
  onClose: () => void
}

/** Добавление и правка контактного лица. */
export function ContactForm({ contact, onSubmit, onClose }: ContactFormProps) {
  const [initial] = useState<ContactDraft>(() => ({
    name: contact?.name ?? "",
    position: contact?.position ?? "",
    phone: contact?.phone ?? "",
  }))
  const [draft, setDraft] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")

  const dirty = JSON.stringify(draft) !== JSON.stringify(initial)
  const title = contact ? "Изменить контактное лицо" : "Новое контактное лицо"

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
        <ContactFields value={draft} required onChange={setDraft} />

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
            {saving ? "Сохраняем" : contact ? "Сохранить" : "Добавить"}
          </Button>
        </div>
      </form>
    </Sheet>
  )
}
