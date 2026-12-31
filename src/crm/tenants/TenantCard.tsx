import { useEffect, useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { Pencil, Plus } from "lucide-react"
import { Button } from "../../components/ui/button"
import { CrmError } from "../api"
import { Detail } from "../components/Detail"
import { Toast, type ToastMessage } from "../components/Toast"
import { ContractForm } from "../contracts/ContractForm"
import { periodText } from "../contracts/period"
import type { ContractSummary } from "../contracts/types"
import { ExpiredBadge } from "../estate/ExpiredBadge"
import { areaText } from "../estate/area"
import * as tenantsApi from "./api"
import { phoneHref, phoneText } from "./phone"
import { TenantForm } from "./TenantForm"
import type { Tenant, TenantDetails, TenantDraft, TenantOffice } from "./types"

export function TenantCard({ id, onSignOut }: { id: number; onSignOut: () => void }) {
  const [tenant, setTenant] = useState<TenantDetails | null>(null)
  const [error, setError] = useState("")
  const [reload, setReload] = useState(0)
  /* Снимок на момент открытия формы: по его версии сервер заметит чужую правку */
  const [editing, setEditing] = useState<Tenant | null>(null)
  const [addingContract, setAddingContract] = useState(false)
  const [toast, setToast] = useState<ToastMessage | null>(null)
  const navigate = useNavigate()

  useEffect(() => {
    let active = true

    tenantsApi
      .fetchTenant(id)
      .then((data) => {
        if (active) setTenant(data)
      })
      .catch((cause: unknown) => {
        if (!active) return
        if (cause instanceof CrmError && cause.status === 401) return onSignOut()
        setError(cause instanceof CrmError ? cause.message : "Не удалось загрузить карточку. Проверьте соединение")
      })

    return () => {
      active = false
    }
  }, [id, onSignOut, reload])

  async function save(source: Tenant, draft: TenantDraft) {
    try {
      setTenant(await tenantsApi.updateTenant(source.id, source.revision, draft))
      setEditing(null)
      setToast({ id: Date.now(), text: "Арендатор сохранён", tone: "success" })
    } catch (cause) {
      if (cause instanceof CrmError && cause.status === 401) onSignOut()
      if (cause instanceof CrmError && cause.status === 409) setReload((current) => current + 1)
      throw cause
    }
  }

  return (
    <div className="px-4 py-5 sm:px-6">
      <Link to="/crm/tenants" className="text-[13px] font-medium text-brand-700">
        Арендаторы
      </Link>

      {!tenant ? (
        <p role={error ? "alert" : undefined} className="mt-3 text-ink-muted">
          {error || "Загружаем карточку"}
        </p>
      ) : (
        <div className="max-w-3xl">
          <div className="mb-4 mt-1 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <h1 className="min-w-0 break-words text-xl font-bold text-brand-900 sm:text-2xl">{tenant.name}</h1>
            <Button variant="outline" size="sm" className="shrink-0" onClick={() => setEditing(tenant)}>
              <Pencil className="h-4 w-4" />
              Изменить
            </Button>
          </div>

          <dl className="card-base grid gap-x-6 gap-y-4 p-4 sm:grid-cols-2 sm:p-6">
            <Detail label="БИН/ИИН">{tenant.bin}</Detail>
            <Detail label="Контактное лицо">{tenant.contact_name}</Detail>
            <Detail label="Телефон">
              {tenant.phone && (
                <a href={phoneHref(tenant.phone)} className="text-brand-700 hover:underline">
                  {phoneText(tenant.phone)}
                </a>
              )}
            </Detail>
            <Detail label="Email">
              {tenant.email && (
                <a href={`mailto:${tenant.email}`} className="text-brand-700 hover:underline">
                  {tenant.email}
                </a>
              )}
            </Detail>
            <Detail label="Комментарий" className="whitespace-pre-line sm:col-span-2">
              {tenant.comment}
            </Detail>
          </dl>

          <Offices offices={tenant.offices} />
          <Contracts
            contracts={tenant.contracts}
            /* Договор всегда относится к офису, поэтому без офиса добавлять нечего */
            onAdd={tenant.offices.length > 0 ? () => setAddingContract(true) : undefined}
          />
        </div>
      )}

      {editing && (
        <TenantForm tenant={editing} onSubmit={(draft) => save(editing, draft)} onClose={() => setEditing(null)} />
      )}

      {addingContract && (
        <ContractForm
          tenantId={id}
          onSaved={(contract) => navigate(`/crm/contracts/${contract.id}`)}
          onClose={() => setAddingContract(false)}
          onSignOut={onSignOut}
        />
      )}

      <div className="pointer-events-none fixed inset-x-4 bottom-4 z-[60] mx-auto flex max-w-md flex-col gap-2 sm:inset-x-auto sm:right-6">
        {toast && <Toast key={toast.id} toast={toast} onDismiss={() => setToast(null)} />}
      </div>
    </div>
  )
}

function Contracts({ contracts, onAdd }: { contracts: ContractSummary[]; onAdd?: () => void }) {
  return (
    <section className="mt-6">
      <h2 className="text-lg font-bold text-brand-900">Договоры</h2>
      {contracts.length === 0 ? (
        <p className="mt-1 text-[14px] text-ink-muted">
          {onAdd ? "Договоров пока нет." : "Договоров пока нет. Добавить договор можно, когда арендатор займёт офис."}
        </p>
      ) : (
        <ul className="card-base mt-3 divide-y divide-brand-50 overflow-hidden">
          {contracts.map((contract) => (
            <li key={contract.id}>
              <Link
                to={`/crm/contracts/${contract.id}`}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 transition-colors hover:bg-brand-50/60 focus-visible:bg-brand-50 focus-visible:outline-none sm:px-6"
              >
                <span className="min-w-0 flex-1 basis-48 [overflow-wrap:anywhere]">
                  <span className="block text-[15px] font-semibold text-brand-900">Договор № {contract.number}</span>
                  <span className="block text-[13px] text-ink-muted">
                    {contract.offices.length === 1 ? "Офис" : "Офисы"} {contract.offices.join(", ")} · {periodText(contract)}
                  </span>
                </span>
                {contract.ended && <ExpiredBadge />}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {onAdd && (
        <Button variant="outline" size="sm" className="mt-3" onClick={onAdd}>
          <Plus className="h-4 w-4" />
          Добавить договор
        </Button>
      )}
    </section>
  )
}

function Offices({ offices }: { offices: TenantOffice[] }) {
  return (
    <section className="mt-6">
      <h2 className="text-lg font-bold text-brand-900">Офисы</h2>
      {offices.length === 0 ? (
        <p className="mt-1 text-[14px] text-ink-muted">
          Сейчас офисы не занимает. Назначить арендатора можно в карточке офиса.
        </p>
      ) : (
        <ul className="card-base mt-3 divide-y divide-brand-50 overflow-hidden">
          {offices.map((office) => (
            <li key={office.id}>
              <Link
                to={`/crm/buildings/${office.building_id}?unit=${office.id}`}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 transition-colors hover:bg-brand-50/60 focus-visible:bg-brand-50 focus-visible:outline-none sm:px-6"
              >
                <span className="min-w-0 flex-1 basis-48 break-words">
                  <span className="block text-[15px] font-semibold text-brand-900">
                    Офис {office.name} · {areaText(office.area)}
                  </span>
                  <span className="block text-[13px] text-ink-muted">
                    {office.building_name}, {office.floor_name} этаж, блок {office.block_label}
                  </span>
                </span>
                {office.expired && <ExpiredBadge />}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
