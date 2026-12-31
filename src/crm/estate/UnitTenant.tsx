import { useState } from "react"
import { Link } from "react-router-dom"
import { UserPlus } from "lucide-react"
import { Button } from "../../components/ui/button"
import { formatDate } from "../format"
import { ExpiredBadge } from "./ExpiredBadge"
import type { EstateUnit, UnitLease } from "./types"

interface UnitTenantProps {
  unit: EstateUnit
  busy: boolean
  /** Открывает выбор арендатора. */
  onChoose: () => void
  onRelease: (leaseId: number) => void
}

/** Блок «Арендатор»: кто занимает офис и что с договором. */
export function UnitTenant({ unit, busy, onChoose, onRelease }: UnitTenantProps) {
  return (
    <section aria-label="Арендатор" className="mt-4 rounded-2xl border border-brand-100 p-4">
      <h3 className="text-[12px] font-semibold uppercase tracking-wide text-ink-muted">Арендатор</h3>
      {unit.lease ? (
        <Occupied key={unit.lease.id} unitName={unit.name} lease={unit.lease} busy={busy} onRelease={onRelease} />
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
  unitName,
  lease,
  busy,
  onRelease,
}: {
  unitName: string
  lease: UnitLease
  busy: boolean
  onRelease: (leaseId: number) => void
}) {
  const [confirming, setConfirming] = useState(false)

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
            <li key={contract.id} className="break-words">
              Договор № {contract.number}
              {contract.ends_on && `, ${contract.ended ? "закончился" : "до"} ${formatDate(contract.ends_on)}`}
            </li>
          ))}
        </ul>
      )}

      {confirming ? (
        <div className="mt-3 rounded-xl bg-brand-50 p-3 text-[13px]">
          <p>Освободить офис {unitName}? Арендатор останется в разделе «Арендаторы».</p>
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
        <Button variant="outline" size="sm" className="mt-3" disabled={busy} onClick={() => setConfirming(true)}>
          Освободить офис
        </Button>
      )}
    </>
  )
}
