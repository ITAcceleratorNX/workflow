import { useState } from "react"
import { Pencil, Plus, Trash2 } from "lucide-react"
import { Button } from "../../components/ui/button"
import { CrmError } from "../api"
import { ConfirmDialog } from "../components/ConfirmDialog"
import * as tenantsApi from "./api"
import { ContactForm } from "./ContactForm"
import { phoneHref, phoneText } from "./phone"
import type { ContactDraft, TenantContact, TenantDetails } from "./types"

interface TenantContactsProps {
  tenant: TenantDetails
  onChange: (tenant: TenantDetails) => void
  /** Контакт изменили или удалили в другой вкладке: карточку пора перечитать. */
  onStale: () => void
  onNotify: (text: string, tone: "success" | "error") => void
  onSignOut: () => void
}

const ACTION = "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-ink-soft transition-colors"

/** Контактные лица арендатора: сколько угодно, вносит любой сотрудник. */
export function TenantContacts({ tenant, onChange, onStale, onNotify, onSignOut }: TenantContactsProps) {
  const [editing, setEditing] = useState<TenantContact | "new" | null>(null)
  const [deleting, setDeleting] = useState<TenantContact | null>(null)
  const [busy, setBusy] = useState(false)

  function handleFailure(cause: unknown) {
    if (!(cause instanceof CrmError)) return
    if (cause.status === 401) onSignOut()
    if (cause.status === 404 || cause.status === 409) onStale()
  }

  async function save(target: TenantContact | "new", draft: ContactDraft) {
    try {
      onChange(
        target === "new"
          ? await tenantsApi.addContact(tenant.id, draft)
          : await tenantsApi.updateContact(target.id, target.revision, draft)
      )
      setEditing(null)
      onNotify(target === "new" ? "Контактное лицо добавлено" : "Контактное лицо сохранено", "success")
    } catch (cause) {
      handleFailure(cause)
      throw cause
    }
  }

  async function remove(contact: TenantContact) {
    setBusy(true)
    try {
      onChange(await tenantsApi.deleteContact(contact.id))
      onNotify("Контактное лицо удалено", "success")
    } catch (cause) {
      handleFailure(cause)
      onNotify(cause instanceof CrmError ? cause.message : "Не удалось удалить. Проверьте соединение", "error")
    } finally {
      setBusy(false)
      setDeleting(null)
    }
  }

  return (
    <section className="mt-6">
      <h2 className="text-lg font-bold text-brand-900">Контактные лица</h2>

      {tenant.contacts.length === 0 ? (
        <p className="mt-1 text-[14px] text-ink-muted">Пока никого нет. Добавьте, кому звонить по аренде.</p>
      ) : (
        <ul className="card-base mt-3 divide-y divide-brand-50 overflow-hidden">
          {tenant.contacts.map((contact) => (
            <li key={contact.id} className="flex items-center gap-1 py-2 pl-4 pr-2 sm:pl-6 sm:pr-4">
              <div className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-4">
                <p className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  <span className="block text-[15px] font-semibold text-brand-900">{contact.name}</span>
                  {contact.position && <span className="block text-[13px] text-ink-muted">{contact.position}</span>}
                </p>
                {contact.phone ? (
                  <a
                    href={phoneHref(contact.phone)}
                    className="inline-block py-1.5 text-[15px] font-medium text-brand-700 [overflow-wrap:anywhere] hover:underline"
                  >
                    {phoneText(contact.phone)}
                  </a>
                ) : (
                  <span className="text-[13px] text-ink-soft">Телефон не указан</span>
                )}
              </div>
              <button
                type="button"
                aria-label={`Изменить контактное лицо ${contact.name}`}
                className={`${ACTION} hover:bg-brand-50 hover:text-brand-800`}
                onClick={() => setEditing(contact)}
              >
                <Pencil className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label={`Удалить контактное лицо ${contact.name}`}
                className={`${ACTION} hover:bg-rose-50 hover:text-rose-600`}
                onClick={() => setDeleting(contact)}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <Button variant="outline" size="sm" className="mt-3" onClick={() => setEditing("new")}>
        <Plus className="h-4 w-4" />
        Добавить контакт
      </Button>

      {editing && (
        <ContactForm
          contact={editing === "new" ? undefined : editing}
          onSubmit={(draft) => save(editing, draft)}
          onClose={() => setEditing(null)}
        />
      )}

      {deleting && (
        <ConfirmDialog
          title="Удалить контактное лицо?"
          description={`${deleting.name} исчезнет из карточки навсегда. Сам арендатор, офисы и договоры останутся.`}
          confirmLabel="Удалить"
          busy={busy}
          onConfirm={() => void remove(deleting)}
          onCancel={() => setDeleting(null)}
        />
      )}
    </section>
  )
}
