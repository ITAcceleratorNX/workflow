import { useCallback, useEffect, useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { Pencil, Trash2 } from "lucide-react"
import { Button } from "../../components/ui/button"
import { CrmError } from "../api"
import { ConfirmDialog } from "../components/ConfirmDialog"
import { Detail } from "../components/Detail"
import { Toast, type ToastMessage } from "../components/Toast"
import { ExpiredBadge } from "../estate/ExpiredBadge"
import { areaText } from "../estate/area"
import { formatDate } from "../format"
import * as contractsApi from "./api"
import { ContractDocuments } from "./ContractDocuments"
import { ContractForm } from "./ContractForm"
import type { Contract, ContractOffice } from "./types"

export function ContractCard({ id, onSignOut }: { id: number; onSignOut: () => void }) {
  const navigate = useNavigate()
  const [contract, setContract] = useState<Contract | null>(null)
  const [error, setError] = useState("")
  const [reload, setReload] = useState(0)
  /* Снимок на момент открытия формы: по его версии сервер заметит чужую правку */
  const [editing, setEditing] = useState<Contract | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [toast, setToast] = useState<ToastMessage | null>(null)

  const notify = useCallback((text: string, tone: ToastMessage["tone"]) => {
    setToast({ id: Date.now(), text, tone })
  }, [])

  useEffect(() => {
    let active = true

    contractsApi
      .fetchContract(id)
      .then((data) => {
        if (active) setContract(data)
      })
      .catch((cause: unknown) => {
        if (!active) return
        if (cause instanceof CrmError && cause.status === 401) return onSignOut()
        setError(cause instanceof CrmError ? cause.message : "Не удалось загрузить договор. Проверьте соединение")
      })

    return () => {
      active = false
    }
  }, [id, onSignOut, reload])

  async function remove(source: Contract) {
    setDeleting(true)
    try {
      await contractsApi.deleteContract(source.id)
      navigate(`/crm/tenants/${source.tenant.id}`, { replace: true })
    } catch (cause) {
      if (cause instanceof CrmError && cause.status === 401) return onSignOut()
      notify(cause instanceof CrmError ? cause.message : "Не удалось удалить договор. Проверьте соединение", "error")
      setDeleting(false)
      setConfirming(false)
    }
  }

  return (
    <div className="px-4 py-5 sm:px-6">
      <Link to="/crm/tenants" className="text-[13px] font-medium text-brand-700">
        Арендаторы
      </Link>

      {!contract ? (
        <p role={error ? "alert" : undefined} className="mt-3 text-ink-muted">
          {error || "Загружаем договор"}
        </p>
      ) : (
        <div className="max-w-3xl">
          <div className="mb-4 mt-1 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <h1 className="text-xl font-bold text-brand-900 [overflow-wrap:anywhere] sm:text-2xl">
                Договор № {contract.number}
              </h1>
              {contract.ended && <ExpiredBadge className="mt-2" />}
            </div>
            <div className="flex shrink-0 gap-2">
              <Button variant="outline" size="sm" onClick={() => setEditing(contract)}>
                <Pencil className="h-4 w-4" />
                Изменить
              </Button>
              <Button variant="outline" size="sm" onClick={() => setConfirming(true)}>
                <Trash2 className="h-4 w-4" />
                Удалить
              </Button>
            </div>
          </div>

          <dl className="card-base grid gap-x-6 gap-y-4 p-4 sm:grid-cols-2 sm:p-6">
            <Detail label="Арендатор" className="sm:col-span-2">
              <Link to={`/crm/tenants/${contract.tenant.id}`} className="text-brand-700 hover:underline">
                {contract.tenant.name}
              </Link>
            </Detail>
            <Detail label="Начало">{contract.starts_on && formatDate(contract.starts_on)}</Detail>
            <Detail label="Окончание">{contract.ends_on ? formatDate(contract.ends_on) : "Без срока"}</Detail>
          </dl>

          <ContractDocuments contract={contract} onChange={setContract} onNotify={notify} onSignOut={onSignOut} />

          <section className="mt-6">
            <h2 className="text-lg font-bold text-brand-900">Офисы</h2>
            <ul className="card-base mt-3 divide-y divide-brand-50 overflow-hidden">
              {contract.offices.map((office) => (
                <li key={office.id}>
                  <Office office={office} />
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}

      {editing && (
        <ContractForm
          tenantId={editing.tenant.id}
          contract={editing}
          onSaved={(updated) => {
            setContract(updated)
            setEditing(null)
            notify("Договор сохранён", "success")
          }}
          onConflict={() => setReload((current) => current + 1)}
          onClose={() => setEditing(null)}
          onSignOut={onSignOut}
        />
      )}

      {confirming && contract && (
        <ConfirmDialog
          title={`Удалить договор № ${contract.number}?`}
          description={
            contract.documents.length > 0
              ? "Вместе с ним навсегда удалятся загруженные файлы и ссылки. Арендатор и офисы останутся."
              : "Восстановить его будет нельзя. Арендатор и офисы останутся."
          }
          confirmLabel="Удалить"
          busy={deleting}
          onConfirm={() => void remove(contract)}
          onCancel={() => setConfirming(false)}
        />
      )}

      <div className="pointer-events-none fixed inset-x-4 bottom-4 z-[60] mx-auto flex max-w-md flex-col gap-2 sm:inset-x-auto sm:right-6">
        {toast && <Toast key={toast.id} toast={toast} onDismiss={() => setToast(null)} />}
      </div>
    </div>
  )
}

/** Архивный офис в шахматке не открыть, поэтому ссылки у него нет. */
function Office({ office }: { office: ContractOffice }) {
  const text = (
    <>
      <span className="block text-[15px] font-semibold text-brand-900">
        Офис {office.name} · {areaText(office.area)}
      </span>
      <span className="block text-[13px] text-ink-muted">
        {office.building_name}, {office.floor_name} этаж, блок {office.block_label}
        {office.archived ? " · в архиве" : !office.occupied && " · освобождён"}
      </span>
    </>
  )

  if (office.archived) return <div className="break-words px-4 py-3 sm:px-6">{text}</div>
  return (
    <Link
      to={`/crm/buildings/${office.building_id}?unit=${office.id}`}
      className="block break-words px-4 py-3 transition-colors hover:bg-brand-50/60 focus-visible:bg-brand-50 focus-visible:outline-none sm:px-6"
    >
      {text}
    </Link>
  )
}
