import { useEffect, useState } from "react"
import { Loader2, Plus } from "lucide-react"
import { Button } from "../../components/ui/button"
import { cn } from "../../lib/utils"
import { CrmError } from "../api"
import { INPUT_BASE, INPUT_HEIGHT, borderFor } from "../components/fieldStyles"
import * as tenantsApi from "../tenants/api"
import { matchesTenant } from "../tenants/search"
import { TenantForm } from "../tenants/TenantForm"
import type { Tenant, TenantDraft } from "../tenants/types"

interface TenantPickerProps {
  busy: boolean
  onAssign: (tenantId: number) => void
  onCancel: () => void
  onSignOut: () => void
}

/** Выбор арендатора для свободного офиса. Нового можно добавить, не уходя из карточки. */
export function TenantPicker({ busy, onAssign, onCancel, onSignOut }: TenantPickerProps) {
  const [tenants, setTenants] = useState<Tenant[] | null>(null)
  const [error, setError] = useState("")
  const [query, setQuery] = useState("")
  const [chosenId, setChosenId] = useState<number | null>(null)
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    let active = true

    tenantsApi
      .fetchTenants()
      .then((rows) => {
        if (active) setTenants(rows)
      })
      .catch((cause: unknown) => {
        if (!active) return
        if (cause instanceof CrmError && cause.status === 401) return onSignOut()
        setError(cause instanceof CrmError ? cause.message : "Не удалось загрузить арендаторов. Проверьте соединение")
      })

    return () => {
      active = false
    }
  }, [onSignOut])

  const found = (tenants ?? []).filter((tenant) => matchesTenant(tenant, query))
  /* Скрытого поиском арендатора назначить нельзя: менеджер его не видит */
  const chosen = found.find((tenant) => tenant.id === chosenId)

  async function create(draft: TenantDraft) {
    try {
      const tenant = await tenantsApi.createTenant(draft)
      setTenants((current) => [tenant, ...(current ?? [])])
      setQuery("")
      setChosenId(tenant.id)
      setCreating(false)
    } catch (cause) {
      if (cause instanceof CrmError && cause.status === 401) onSignOut()
      throw cause
    }
  }

  return (
    <div className="mt-4">
      <h3 className="text-[15px] font-bold text-brand-900">Кому сдан офис</h3>

      {error ? (
        <p role="alert" className="mt-2 text-[13px] font-medium text-rose-700">
          {error}
        </p>
      ) : !tenants ? (
        <p className="mt-2 text-[13px] text-ink-muted">Загружаем арендаторов</p>
      ) : (
        <>
          {tenants.length > 0 && (
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Название, БИН/ИИН, телефон"
              aria-label="Поиск арендатора"
              className={cn(INPUT_BASE, INPUT_HEIGHT, "mt-3", borderFor(false))}
            />
          )}

          {found.length === 0 ? (
            <p className="mt-3 text-[13px] text-ink-muted">
              {tenants.length === 0 ? "Арендаторов пока нет. Добавьте первого." : "Никого не нашли."}
            </p>
          ) : (
            <div
              role="radiogroup"
              aria-label="Арендатор"
              className="mt-3 max-h-60 divide-y divide-brand-50 overflow-y-auto rounded-xl border border-brand-100"
            >
              {found.map((tenant) => (
                <label
                  key={tenant.id}
                  className={cn(
                    "flex cursor-pointer items-start gap-3 px-3 py-2.5 text-[14px]",
                    tenant.id === chosenId ? "bg-brand-50" : "hover:bg-brand-50/60"
                  )}
                >
                  <input
                    type="radio"
                    name="tenant"
                    className="mt-1 accent-orange-500"
                    checked={tenant.id === chosenId}
                    onChange={() => setChosenId(tenant.id)}
                  />
                  <span className="min-w-0 break-words">
                    <span className="block font-semibold text-brand-900">{tenant.name}</span>
                    {tenant.bin && <span className="block text-[12px] text-ink-muted">{tenant.bin}</span>}
                  </span>
                </label>
              ))}
            </div>
          )}

          <button
            type="button"
            className="mt-2 inline-flex h-10 items-center gap-1.5 text-[14px] font-semibold text-brand-700"
            onClick={() => setCreating(true)}
          >
            <Plus className="h-4 w-4" />
            Новый арендатор
          </button>
        </>
      )}

      <div className="mt-3 flex gap-2">
        <Button size="sm" disabled={busy || !chosen} onClick={() => chosen && onAssign(chosen.id)}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {busy ? "Назначаем" : "Назначить"}
        </Button>
        <Button variant="outline" size="sm" disabled={busy} onClick={onCancel}>
          Отмена
        </Button>
      </div>

      {creating && <TenantForm onSubmit={create} onClose={() => setCreating(false)} />}
    </div>
  )
}
