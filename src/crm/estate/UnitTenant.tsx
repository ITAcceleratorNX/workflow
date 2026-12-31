import { useEffect, useRef, useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { Plus, UserPlus } from "lucide-react"
import { Button } from "../../components/ui/button"
import { ContractForm } from "../contracts/ContractForm"
import { formatDate } from "../format"
import { ExpiredBadge } from "./ExpiredBadge"
import type { EstateUnit, UnitLease } from "./types"

interface UnitTenantProps {
  unit: EstateUnit
  busy: boolean
  /** Прокрутить страницу, если блок оказался ниже края экрана. */
  reveal: boolean
  /** Открывает выбор арендатора. */
  onChoose: () => void
  onRelease: (leaseId: number) => void
  onSignOut: () => void
}

/** Блок «Арендатор»: кто занимает офис и что с договором. */
export function UnitTenant({ unit, busy, reveal, onChoose, onRelease, onSignOut }: UnitTenantProps) {
  const sectionRef = useRef<HTMLElement>(null)

  /* nearest: если блок уже виден, страница не сдвинется */
  useEffect(() => {
    if (reveal) sectionRef.current?.scrollIntoView({ block: "nearest" })
  }, [reveal])

  return (
    <section
      ref={sectionRef}
      aria-label="Арендатор"
      className="mt-4 scroll-mb-4 rounded-2xl border border-brand-100 p-4"
    >
      <h3 className="text-[12px] font-semibold uppercase tracking-wide text-ink-muted">Арендатор</h3>
      {unit.lease ? (
        <Occupied
          key={unit.lease.id}
          unit={unit}
          lease={unit.lease}
          busy={busy}
          onRelease={onRelease}
          onSignOut={onSignOut}
        />
      ) : (
        <>
          <p className="mt-1 text-[15px] font-semibold text-brand-900">Офис свободен</p>
          <Button variant="outline" size="sm" className="mt-3" disabled={busy} onClick={onChoose}>
            <UserPlus className="h-4 w-4" />
            Назначить арендатора
          </Button>
        </>
      )}
    </section>
  )
}

function Occupied({
  unit,
  lease,
  busy,
  onRelease,
  onSignOut,
}: {
  unit: EstateUnit
  lease: UnitLease
  busy: boolean
  onRelease: (leaseId: number) => void
  onSignOut: () => void
}) {
  const navigate = useNavigate()
  const [confirming, setConfirming] = useState(false)
  const [addingContract, setAddingContract] = useState(false)

  return (
    <>
      <Link
        to={`/crm/tenants/${lease.tenant.id}`}
        className="mt-1 block break-words text-[15px] font-semibold text-brand-700 hover:underline"
      >
        {lease.tenant.name}
      </Link>

      {lease.expired && <ExpiredBadge className="mt-2" />}

      {lease.contracts.length === 0 ? (
        <p className="mt-2 text-[13px] text-ink-muted">Договор не добавлен</p>
      ) : (
        <ul className="mt-2 space-y-1 text-[13px] text-ink-muted">
          {lease.contracts.map((contract) => (
            <li key={contract.id} className="[overflow-wrap:anywhere]">
              <Link to={`/crm/contracts/${contract.id}`} className="font-semibold text-brand-700 hover:underline">
                Договор № {contract.number}
              </Link>
              {contract.ends_on && `, ${contract.ended ? "закончился" : "до"} ${formatDate(contract.ends_on)}`}
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        className="mt-1 inline-flex h-9 items-center gap-1.5 text-[13px] font-semibold text-brand-700"
        onClick={() => setAddingContract(true)}
      >
        <Plus className="h-4 w-4" />
        Добавить договор
      </button>

      {addingContract && (
        <ContractForm
          tenantId={lease.tenant.id}
          unitId={unit.id}
          onSaved={(contract) => navigate(`/crm/contracts/${contract.id}`)}
          onClose={() => setAddingContract(false)}
          onSignOut={onSignOut}
        />
      )}

      {confirming ? (
        <div className="mt-3 rounded-xl bg-brand-50 p-3 text-[13px]">
          <p>Освободить офис {unit.name}? Арендатор останется в разделе «Арендаторы».</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" disabled={busy} onClick={() => onRelease(lease.id)}>
              {busy ? "Освобождаем" : "Освободить"}
            </Button>
            <Button variant="outline" size="sm" disabled={busy} onClick={() => setConfirming(false)}>
              Отмена
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-2">
          <Button variant="outline" size="sm" disabled={busy} onClick={() => setConfirming(true)}>
            Освободить офис
          </Button>
        </div>
      )}
    </>
  )
}
