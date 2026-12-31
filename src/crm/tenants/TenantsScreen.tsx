import { useEffect, useMemo, useState } from "react"
import { Link, useNavigate, useSearchParams } from "react-router-dom"
import { Plus, Search, X } from "lucide-react"
import { Button } from "../../components/ui/button"
import { cn } from "../../lib/utils"
import { CrmError } from "../api"
import { INPUT_BASE, INPUT_HEIGHT, borderFor } from "../components/fieldStyles"
import * as tenantsApi from "./api"
import { phoneText } from "./phone"
import { listedContact, matchesTenant } from "./search"
import { TenantForm } from "./TenantForm"
import type { Tenant, TenantDraft } from "./types"

const COLUMNS =
  "md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1.2fr)_minmax(0,1.4fr)] md:gap-4"

export function TenantsScreen({ onSignOut }: { onSignOut: () => void }) {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [tenants, setTenants] = useState<Tenant[] | null>(null)
  const [error, setError] = useState("")
  const [attempt, setAttempt] = useState(0)
  const [creating, setCreating] = useState(false)

  /* Поиск в адресе: возврат из карточки открывает тот же список */
  const query = params.get("q") ?? ""
  const found = useMemo(() => (tenants ?? []).filter((tenant) => matchesTenant(tenant, query)), [query, tenants])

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
  }, [attempt, onSignOut])

  function retry() {
    setError("")
    setAttempt((current) => current + 1)
  }

  const setQuery = (value: string) => setParams(value ? { q: value } : {}, { replace: true })

  async function create(draft: TenantDraft) {
    try {
      const tenant = await tenantsApi.createTenant(draft)
      navigate(`/crm/tenants/${tenant.id}`)
    } catch (cause) {
      if (cause instanceof CrmError && cause.status === 401) onSignOut()
      throw cause
    }
  }

  const addButton = (className?: string) => (
    <Button className={className} onClick={() => setCreating(true)}>
      <Plus className="h-4 w-4" />
      Добавить арендатора
    </Button>
  )

  return (
    <div className="px-4 py-5 sm:px-6">
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-brand-900 sm:text-2xl">Арендаторы</h1>
          <p className="mt-0.5 text-[13px] text-ink-muted">Компании и люди, которые арендуют офисы.</p>
        </div>
        {addButton()}
      </div>

      {error ? (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-[14px] text-rose-900">
          <p className="font-medium">{error}</p>
          <button type="button" className="mt-1 font-semibold underline" onClick={retry}>
            Повторить
          </button>
        </div>
      ) : !tenants ? (
        <p className="text-ink-muted">Загружаем арендаторов</p>
      ) : tenants.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-brand-200 bg-white px-6 py-12 text-center">
          <p className="text-[15px] font-semibold text-brand-900">Арендаторов пока нет</p>
          <p className="mt-1 text-[13px] text-ink-muted">Добавьте первого, чтобы хранить его контакты в CRM.</p>
          {addButton("mt-4")}
        </div>
      ) : (
        <>
          <div className="relative mb-3 sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Название, БИН/ИИН, контакт, телефон"
              aria-label="Поиск арендаторов"
              className={cn(
                INPUT_BASE,
                INPUT_HEIGHT,
                "pl-9 pr-10 [&::-webkit-search-cancel-button]:hidden",
                borderFor(false)
              )}
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Очистить поиск"
                className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-ink-soft transition-colors hover:bg-brand-50 hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {found.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-brand-200 bg-white px-4 py-8 text-center text-[14px] text-ink-muted">
              Никого не нашли. Проверьте запрос или очистите поиск.
            </p>
          ) : (
            <div className="card-base overflow-hidden">
              <div
                aria-hidden="true"
                className={cn(
                  "hidden border-b border-brand-100 bg-brand-50/70 px-4 py-3 text-[12px] font-semibold uppercase tracking-wide text-ink-muted md:grid",
                  COLUMNS
                )}
              >
                <span>Арендатор</span>
                <span>БИН/ИИН</span>
                <span>Контактное лицо</span>
                <span>Телефон</span>
                <span>Email</span>
              </div>
              <ul className="divide-y divide-brand-50">
                {found.map((tenant) => {
                  const contact = listedContact(tenant, query)
                  const others = tenant.contacts.length - 1
                  return (
                    <li key={tenant.id}>
                      <Link
                        to={`/crm/tenants/${tenant.id}`}
                        className={cn(
                          "grid grid-cols-1 gap-1 px-4 py-3 text-[14px] text-ink-muted transition-colors hover:bg-brand-50/60 focus-visible:bg-brand-50 focus-visible:outline-none md:items-center",
                          COLUMNS
                        )}
                      >
                        <span className="break-words font-semibold text-brand-900">{tenant.name}</span>
                        {/* Пустая ячейка держит колонку на компьютере, на телефоне строки не нужно */}
                        <Cell>{tenant.bin}</Cell>
                        <Cell>{contact && (others > 0 ? `${contact.name} и ещё ${others}` : contact.name)}</Cell>
                        <Cell>{contact?.phone && phoneText(contact.phone)}</Cell>
                        <Cell>{tenant.email}</Cell>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
        </>
      )}

      {creating && <TenantForm onSubmit={create} onClose={() => setCreating(false)} />}
    </div>
  )
}

function Cell({ children }: { children?: string | null }) {
  return <span className={cn("break-words", !children && "hidden md:block")}>{children}</span>
}
