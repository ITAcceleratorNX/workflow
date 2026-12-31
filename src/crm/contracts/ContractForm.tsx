import { useEffect, useState, type FormEvent } from "react"
import { Loader2 } from "lucide-react"
import { Button } from "../../components/ui/button"
import { CrmError } from "../api"
import { Field, FieldBlock, TextInput } from "../components/fields"
import { Sheet } from "../components/Sheet"
import { areaText } from "../estate/area"
import * as tenantsApi from "../tenants/api"
import * as contractsApi from "./api"
import type { Contract, ContractDraft } from "./types"

interface ContractFormProps {
  tenantId: number
  /** Без договора форма создаёт новый. */
  contract?: Contract
  /** Офис, из карточки которого открыли форму. */
  unitId?: number
  onSaved: (contract: Contract) => void
  /** Договор успели изменить в другой вкладке: карточку под формой нужно обновить. */
  onConflict?: () => void
  onClose: () => void
  onSignOut: () => void
}

interface OfficeOption {
  id: number
  name: string
  area: number
  building_name: string
  floor_name: string
  /** Офис записан в договоре, но арендатор его уже не занимает. */
  released: boolean
}

const OFFLINE = "Проверьте соединение и попробуйте снова"

/** Создание и правка договора. Документы добавляются в карточке договора. */
export function ContractForm({
  tenantId,
  contract,
  unitId,
  onSaved,
  onConflict,
  onClose,
  onSignOut,
}: ContractFormProps) {
  const [draft, setDraft] = useState<ContractDraft>(() => ({
    number: contract?.number ?? "",
    starts_on: contract?.starts_on ?? "",
    ends_on: contract?.ends_on ?? "",
    unit_ids: contract ? contract.offices.map((office) => office.id) : unitId ? [unitId] : [],
  }))
  const [touched, setTouched] = useState(false)
  const [offices, setOffices] = useState<OfficeOption[] | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")

  const title = contract ? "Изменить договор" : "Новый договор"

  /* Выбирать можно из офисов, которые арендатор занимает сейчас, и тех, что уже в договоре */
  useEffect(() => {
    let active = true

    tenantsApi
      .fetchTenant(tenantId)
      .then((tenant) => {
        if (!active) return
        const occupied = tenant.offices.map((office) => ({ ...office, released: false }))
        const released = (contract?.offices ?? [])
          .filter((office) => !occupied.some((item) => item.id === office.id))
          .map((office) => ({ ...office, released: true }))
        const options = [...occupied, ...released]
        setOffices(options)
        if (options.length === 1) {
          setDraft((current) => (current.unit_ids.length ? current : { ...current, unit_ids: [options[0].id] }))
        }
      })
      .catch((cause: unknown) => {
        if (!active) return
        if (cause instanceof CrmError && cause.status === 401) return onSignOut()
        setError(cause instanceof CrmError ? cause.message : `Не удалось загрузить офисы. ${OFFLINE}`)
      })

    return () => {
      active = false
    }
  }, [contract, onSignOut, tenantId])

  function change(part: Partial<ContractDraft>) {
    setTouched(true)
    setDraft((current) => ({ ...current, ...part }))
  }

  const toggleOffice = (id: number) =>
    change({
      unit_ids: draft.unit_ids.includes(id) ? draft.unit_ids.filter((item) => item !== id) : [...draft.unit_ids, id],
    })

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    if (!draft.number.trim()) return setError("Укажите номер договора")
    /* Недописанную дату браузер отдаёт пустой: без проверки договор молча стал бы бессрочным */
    if (event.currentTarget.querySelector("input[type=date]:invalid")) {
      return setError("Допишите дату до конца или очистите поле")
    }
    if (draft.unit_ids.length === 0) return setError("Выберите хотя бы один офис")

    setSaving(true)
    setError("")
    try {
      onSaved(
        contract
          ? await contractsApi.updateContract(contract.id, contract.revision, draft)
          : await contractsApi.createContract(tenantId, draft)
      )
    } catch (cause) {
      if (cause instanceof CrmError && cause.status === 401) onSignOut()
      if (cause instanceof CrmError && cause.status === 409) onConflict?.()
      setError(cause instanceof CrmError ? cause.message : `Не удалось сохранить. ${OFFLINE}`)
      setSaving(false)
    }
  }

  return (
    <Sheet label={title} onDismiss={touched || saving ? undefined : onClose}>
      {/* noValidate: ошибки показываем своим текстом, а не подсказкой браузера */}
      <form noValidate onSubmit={(event) => void handleSubmit(event)}>
        <h2 className="text-lg font-bold text-brand-900">{title}</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field label="Номер договора" required className="sm:col-span-2">
            <TextInput value={draft.number} onChange={(number) => change({ number })} placeholder="12/2026" />
          </Field>
          <Field label="Начало">
            <TextInput type="date" value={draft.starts_on} onChange={(starts_on) => change({ starts_on })} />
          </Field>
          <Field label="Окончание" hint="Пусто, если договор без срока">
            <TextInput type="date" value={draft.ends_on} onChange={(ends_on) => change({ ends_on })} />
          </Field>
          <FieldBlock label="Офисы" required className="sm:col-span-2">
            {offices ? (
              <div
                role="group"
                aria-label="Офисы"
                className="max-h-52 divide-y divide-brand-50 overflow-y-auto rounded-xl border border-brand-200"
              >
                {offices.map((office) => (
                  <label key={office.id} className="flex cursor-pointer items-start gap-3 px-3 py-2.5 text-[14px]">
                    <input
                      type="checkbox"
                      className="mt-1 accent-orange-500"
                      checked={draft.unit_ids.includes(office.id)}
                      onChange={() => toggleOffice(office.id)}
                    />
                    <span className="min-w-0 break-words">
                      <span className="block font-semibold text-brand-900">
                        Офис {office.name} · {areaText(office.area)}
                      </span>
                      <span className="block text-[12px] text-ink-muted">
                        {office.building_name}, {office.floor_name} этаж
                        {office.released && " · освобождён"}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            ) : (
              <p className="text-[13px] text-ink-muted">{error ? "Список не загрузился" : "Загружаем офисы"}</p>
            )}
          </FieldBlock>
        </div>

        {error && (
          <p role="alert" className="mt-3 text-[13px] font-medium text-rose-700">
            {error}
          </p>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Отмена
          </Button>
          <Button type="submit" disabled={saving || !offices}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {saving ? "Сохраняем" : contract ? "Сохранить" : "Создать"}
          </Button>
        </div>
      </form>
    </Sheet>
  )
}
