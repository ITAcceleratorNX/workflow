import { NavLink, useLocation } from "react-router-dom"
import { Building2, Inbox, Kanban, LogOut, Archive, CircleUserRound, IdCard, Menu, Users, X, type LucideIcon } from "lucide-react"
import { useState, type ReactNode } from "react"
import { cn } from "../../lib/utils"
import type { CrmUser } from "../api"
import { ProfileSheet } from "../auth/ProfileSheet"

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  end: boolean
  /** Адрес без своего пункта меню: подсвечивает этот раздел. */
  related?: string
}

const SALES: NavItem[] = [
  { to: "/crm", label: "Заявки", icon: Inbox, end: true },
  { to: "/crm/board", label: "Доска", icon: Kanban, end: false },
  { to: "/crm/archive", label: "Архив", icon: Archive, end: false },
]

const ESTATE: NavItem[] = [
  { to: "/crm/buildings", label: "Бизнес-центры", icon: Building2, end: false },
  { to: "/crm/tenants", label: "Арендаторы", icon: Users, end: false, related: "/crm/contracts" },
]

const HEADER_BUTTON =
  "flex h-10 min-w-0 items-center gap-2 rounded-xl px-3 text-[14px] font-medium text-ink-muted transition-colors hover:bg-brand-50 hover:text-brand-800"

/** Раздел видит только администратор. */
const TEAM: NavItem[] = [{ to: "/crm/staff", label: "Сотрудники", icon: IdCard, end: false }]

const isRelated = (item: NavItem, path: string) => Boolean(item.related && path.startsWith(item.related))

function NavGroup({
  title,
  items,
  onNavigate,
}: {
  title: string
  items: NavItem[]
  onNavigate: () => void
}) {
  const { pathname } = useLocation()

  return (
    <div>
      <p className="px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-soft">{title}</p>
      <div className="mt-2 space-y-1">
        {items.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                "flex items-center gap-2 rounded-xl px-3 py-2 text-[14px] font-medium transition-colors",
                isActive || isRelated(item, pathname) ? "bg-brand-50 text-brand-800" : "text-ink-muted hover:bg-brand-50 hover:text-brand-800"
              )
            }
          >
            <item.icon className="h-4 w-4" />
            {item.label}
          </NavLink>
        ))}
      </div>
    </div>
  )
}

interface CrmShellProps {
  user: CrmUser
  onSignOut: () => void
  children: ReactNode
}

export function CrmShell({ user, onSignOut, children }: CrmShellProps) {
  const [open, setOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const location = useLocation()

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-4 py-4">
        <img
          src="/logo-40.webp"
          srcSet="/logo-40.webp 1x, /logo-80.webp 2x"
          alt=""
          className="h-9 w-9 rounded-lg object-contain"
          width={36}
          height={36}
        />
        <div className="leading-tight">
          <div className="text-[15px] font-extrabold tracking-tight text-brand-900">
            TMK <span className="text-orange-500">WorkFlow</span>
          </div>
          <div className="text-[11px] font-medium uppercase tracking-wider text-ink-soft">CRM</div>
        </div>
      </div>

      <nav className="flex-1 space-y-6 px-3 py-2">
        <NavGroup title="Продажи" items={SALES} onNavigate={() => setOpen(false)} />
        <NavGroup title="Управление арендой" items={ESTATE} onNavigate={() => setOpen(false)} />
        {user.role === "admin" && <NavGroup title="Команда" items={TEAM} onNavigate={() => setOpen(false)} />}
      </nav>
    </div>
  )

  return (
    <div className="min-h-screen bg-brand-50/60 lg:flex">
      <aside className="hidden w-64 shrink-0 border-r border-brand-100 bg-white lg:block">{sidebar}</aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="Закрыть меню"
            className="absolute inset-0 bg-brand-900/40"
            onClick={() => setOpen(false)}
          />
          <div className="relative h-full w-72 bg-white shadow-float">{sidebar}</div>
        </div>
      )}

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-brand-100 bg-white/95 px-4 backdrop-blur">
          <button
            type="button"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-ink-muted hover:bg-brand-50 lg:hidden"
            onClick={() => setOpen((value) => !value)}
            aria-label={open ? "Закрыть меню" : "Открыть меню"}
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <p className="truncate text-[13px] font-medium text-ink-muted lg:hidden">
            {[...ESTATE, ...TEAM].find(
              (item) => location.pathname.startsWith(item.to) || isRelated(item, location.pathname)
            )?.label ?? "Продажи"}
          </p>
          <div className="ml-auto flex min-w-0 items-center gap-1">
            <button
              type="button"
              onClick={() => setProfileOpen(true)}
              aria-label={`Мой профиль: ${user.name}`}
              className={HEADER_BUTTON}
            >
              <CircleUserRound className="h-5 w-5 shrink-0 sm:h-4 sm:w-4" />
              <span className="hidden max-w-56 truncate sm:inline">{user.name}</span>
            </button>
            <button type="button" onClick={onSignOut} aria-label="Выйти" className={HEADER_BUTTON}>
              <LogOut className="h-5 w-5 shrink-0 sm:h-4 sm:w-4" />
              <span className="hidden sm:inline">Выйти</span>
            </button>
          </div>
        </header>

        {children}
      </div>

      {profileOpen && <ProfileSheet user={user} onClose={() => setProfileOpen(false)} onSignOut={onSignOut} />}
    </div>
  )
}
