import { useCallback, useEffect, useState } from "react"
import { Navigate, useLocation } from "react-router-dom"
import { Loader2 } from "lucide-react"
import * as api from "./api"
import type { CrmUser, FirstAdminDraft } from "./api"
import { LoginScreen } from "./auth/LoginScreen"
import { SetupScreen } from "./auth/SetupScreen"
import { LeadsScreen } from "./components/LeadsScreen"
import { BoardScreen } from "./components/BoardScreen"
import { CrmShell } from "./components/CrmShell"
import { ContractCard } from "./contracts/ContractCard"
import { BuildingsScreen } from "./estate/BuildingsScreen"
import { BuildingWorkspace } from "./estate/BuildingWorkspace"
import { StaffScreen } from "./staff/StaffScreen"
import { TenantCard } from "./tenants/TenantCard"
import { TenantsScreen } from "./tenants/TenantsScreen"

type Access =
  | { state: "checking" }
  | { state: "setup" }
  | { state: "guest"; note?: string }
  | { state: "signed-in"; user: CrmUser }

/**
 * Точка входа CRM (маршрут /crm).
 *
 * Экран определяется наличием действующей сессии: сервер решает, пускать ли
 * дальше, а страница только показывает нужное состояние.
 */
function CrmPage() {
  const location = useLocation()
  const [access, setAccess] = useState<Access>({ state: "checking" })

  /* Служебный экран не должен попадать в поисковую выдачу */
  useEffect(() => {
    document.title = "CRM · TMK WorkFlow"

    const robots = document.createElement("meta")
    robots.setAttribute("name", "robots")
    robots.setAttribute("content", "noindex, nofollow")
    document.head.appendChild(robots)

    return () => robots.remove()
  }, [])

  useEffect(() => {
    let active = true

    api
      .fetchSession()
      .then(({ user, setup }) => {
        if (active) setAccess(user ? { state: "signed-in", user } : { state: setup ? "setup" : "guest" })
      })
      .catch(() => {
        if (active) setAccess({ state: "guest" })
      })

    return () => {
      active = false
    }
  }, [])

  const handleLogin = useCallback(async (login: string, password: string) => {
    setAccess({ state: "signed-in", user: await api.login(login, password) })
  }, [])

  const handleSetup = useCallback(async (draft: FirstAdminDraft) => {
    try {
      setAccess({ state: "signed-in", user: await api.createFirstAdmin(draft) })
    } catch (cause) {
      /* Пока заполняли форму, администратора создал кто-то другой */
      if (!(cause instanceof api.CrmError) || cause.status !== 409) throw cause
      setAccess({ state: "guest", note: cause.message })
    }
  }, [])

  const handleSignOut = useCallback(() => {
    setAccess({ state: "guest" })
    /* Выход не должен ломать интерфейс, даже если запрос не дошёл */
    void api.logout().catch(() => undefined)
  }, [])

  const handleMeChange = useCallback((user: CrmUser) => setAccess({ state: "signed-in", user }), [])

  if (access.state === "checking") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-brand-50">
        <Loader2 className="h-6 w-6 animate-spin text-brand-400" />
        <span className="sr-only">Проверяем доступ</span>
      </div>
    )
  }

  if (access.state === "setup") return <SetupScreen onSubmit={handleSetup} />
  if (access.state === "guest") return <LoginScreen note={access.note} onSubmit={handleLogin} />

  return (
    <CrmShell user={access.user} onSignOut={handleSignOut}>
      {access.user.role === "admin" && /^\/crm\/staff\/?$/.test(location.pathname) ? (
        <StaffScreen me={access.user} onMeChange={handleMeChange} onSignOut={handleSignOut} />
      ) : (
        <CrmScreen path={location.pathname} onSignOut={handleSignOut} />
      )}
    </CrmShell>
  )
}

function CrmScreen({ path, onSignOut }: { path: string; onSignOut: () => void }) {
  if (path === "/crm" || path === "/crm/") return <LeadsScreen onSignOut={onSignOut} />
  if (path === "/crm/board" || path === "/crm/funnel") return <BoardScreen onSignOut={onSignOut} />
  if (path === "/crm/archive") return <LeadsScreen onSignOut={onSignOut} scope="archive" />
  if (path === "/crm/buildings") return <BuildingsScreen onSignOut={onSignOut} />
  if (/^\/crm\/buildings\/\d+$/.test(path)) return <BuildingWorkspace onSignOut={onSignOut} />
  if (path === "/crm/tenants") return <TenantsScreen onSignOut={onSignOut} />
  const tenantId = /^\/crm\/tenants\/(\d+)$/.exec(path)?.[1]
  if (tenantId) return <TenantCard key={tenantId} id={Number(tenantId)} onSignOut={onSignOut} />
  const contractId = /^\/crm\/contracts\/(\d+)$/.exec(path)?.[1]
  if (contractId) return <ContractCard key={contractId} id={Number(contractId)} onSignOut={onSignOut} />
  return <Navigate to="/crm" replace />
}

export default CrmPage
