import { useCallback, useEffect, useState } from "react"
import { ChevronRight, Plus } from "lucide-react"
import { Button } from "../../components/ui/button"
import { cn } from "../../lib/utils"
import { CrmError, type CrmUser } from "../api"
import { ROLE_LABELS } from "../auth/roles"
import { ConfirmDialog } from "../components/ConfirmDialog"
import { Toast, type ToastMessage } from "../components/Toast"
import * as staffApi from "./api"
import type { IssuedPassword, StaffDraft, StaffUser } from "./api"
import { PasswordSheet } from "./PasswordSheet"
import { StaffForm } from "./StaffForm"

const COLUMNS = "md:grid-cols-[minmax(0,2fr)_minmax(0,1.6fr)_minmax(0,1fr)_1.25rem] md:gap-4"

interface StaffScreenProps {
  me: CrmUser
  /** Администратор поправил своё имя или логин: шапка должна показать новое. */
  onMeChange: (user: CrmUser) => void
  onSignOut: () => void
}

/** Сотрудники CRM: добавить, изменить, выдать пароль, закрыть доступ. Только для администратора. */
export function StaffScreen({ me, onMeChange, onSignOut }: StaffScreenProps) {
  const [users, setUsers] = useState<StaffUser[] | null>(null)
  const [loadError, setLoadError] = useState("")
  const [opened, setOpened] = useState<number | "new" | null>(null)
  const [confirming, setConfirming] = useState<"password" | "disable" | null>(null)
  const [busy, setBusy] = useState(false)
  const [issued, setIssued] = useState<IssuedPassword | null>(null)
  const [toast, setToast] = useState<ToastMessage | null>(null)

  const selected = users?.find((user) => user.id === opened)

  const notify = (text: string, tone: ToastMessage["tone"]) => setToast({ id: Date.now(), text, tone })

  const load = useCallback(async () => {
    try {
      setUsers(await staffApi.fetchStaff())
      setLoadError("")
    } catch (cause) {
      if (cause instanceof CrmError && cause.status === 401) return onSignOut()
      setLoadError(cause instanceof CrmError ? cause.message : "Не удалось загрузить сотрудников. Проверьте соединение")
    }
  }, [onSignOut])

  useEffect(() => {
    void load()
  }, [load])

  async function save(draft: StaffDraft) {
    try {
      if (opened === "new") {
        setIssued(await staffApi.createStaff(draft))
      } else if (opened) {
        const user = await staffApi.updateStaff(opened, draft)
        if (user.id === me.id) onMeChange({ id: user.id, name: user.name, login: user.login, role: user.role })
        notify("Сотрудник сохранён", "success")
      }
      setOpened(null)
      await load()
    } catch (cause) {
      if (cause instanceof CrmError && cause.status === 401) onSignOut()
      throw cause
    }
  }

  /** Действие с доступом: ошибка видна в уведомлении, список перечитывается в любом случае. */
  async function change(work: () => Promise<void>) {
    setBusy(true)
    try {
      await work()
    } catch (cause) {
      if (cause instanceof CrmError && cause.status === 401) return onSignOut()
      notify(cause instanceof CrmError ? cause.message : "Не удалось выполнить. Проверьте соединение", "error")
    } finally {
      setBusy(false)
      setConfirming(null)
    }
    await load()
  }

  const givePassword = (user: StaffUser) => change(async () => setIssued(await staffApi.issuePassword(user.id)))

  /* Без уведомления: результат виден в открытой карточке, а на телефоне оно закрыло бы кнопки */
  const setDisabled = (user: StaffUser, disabled: boolean) =>
    change(async () => {
      await staffApi.setStaffDisabled(user.id, disabled)
    })

  return (
    <div className="max-w-4xl px-4 py-5 sm:px-6">
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-brand-900 sm:text-2xl">Сотрудники</h1>
          <p className="mt-0.5 text-[13px] text-ink-muted">Кто входит в CRM и кого можно назначить ответственным.</p>
        </div>
        <Button onClick={() => setOpened("new")}>
          <Plus className="h-4 w-4" />
          Добавить сотрудника
        </Button>
      </div>

      {loadError && (
        <div role="alert" className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-[14px] text-rose-900">
          <p className="font-medium">{loadError}</p>
          <button type="button" className="mt-1 font-semibold underline" onClick={() => void load()}>
            Повторить
          </button>
        </div>
      )}

      {users ? (
        <div className="card-base overflow-hidden">
          <div
            aria-hidden="true"
            className={cn(
              "hidden border-b border-brand-100 bg-brand-50/70 px-4 py-3 text-[12px] font-semibold uppercase tracking-wide text-ink-muted md:grid",
              COLUMNS
            )}
          >
            <span>Сотрудник</span>
            <span>Логин</span>
            <span>Роль</span>
          </div>
          <ul className="divide-y divide-brand-50">
            {users.map((user) => (
              <li key={user.id}>
                <button
                  type="button"
                  onClick={() => setOpened(user.id)}
                  className={cn(
                    "relative grid w-full grid-cols-1 gap-0.5 py-3 pl-4 pr-10 text-left text-[14px] text-ink-muted transition-colors [overflow-wrap:anywhere] hover:bg-brand-50/60 focus-visible:bg-brand-50 focus-visible:outline-none md:items-center md:pr-4",
                    COLUMNS
                  )}
                >
                  <span className={cn("font-semibold", user.disabled ? "text-ink-muted" : "text-brand-900")}>
                    {user.name}
                    {user.id === me.id && <span className="font-normal text-ink-muted"> (вы)</span>}
                  </span>
                  <span>{user.login}</span>
                  <span>
                    {user.disabled ? (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[12px] font-medium text-slate-600">
                        Доступ закрыт
                      </span>
                    ) : (
                      ROLE_LABELS[user.role]
                    )}
                  </span>
                  <ChevronRight
                    aria-hidden="true"
                    className="absolute right-3 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-soft md:static md:translate-y-0"
                  />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        !loadError && <p className="text-ink-muted">Загружаем сотрудников</p>
      )}

      {opened === "new" && <StaffForm onSubmit={save} onClose={() => setOpened(null)} />}

      {selected && (
        <StaffForm
          key={selected.id}
          user={selected}
          isSelf={selected.id === me.id}
          onSubmit={save}
          onClose={() => setOpened(null)}
        >
          <section className="mt-6 border-t border-brand-100 pt-4">
            <h3 className="text-[15px] font-bold text-brand-900">Доступ</h3>
            {selected.id === me.id ? (
              <p className="mt-1 text-[13px] text-ink-muted">Свой пароль меняется по нажатию на своё имя в шапке.</p>
            ) : selected.disabled ? (
              <>
                <p className="mt-1 text-[13px] text-ink-muted">
                  Доступ закрыт: войти и стать ответственным сотрудник не может. После открытия подойдёт прежний пароль.
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-3"
                  disabled={busy}
                  onClick={() => void setDisabled(selected, false)}
                >
                  Открыть доступ
                </Button>
              </>
            ) : (
              <div className="mt-3 flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => setConfirming("password")}>
                  Выдать новый пароль
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="text-rose-700 hover:text-rose-800"
                  onClick={() => setConfirming("disable")}
                >
                  Закрыть доступ
                </Button>
              </div>
            )}
          </section>
        </StaffForm>
      )}

      {selected && confirming === "password" && (
        <ConfirmDialog
          title="Выдать новый пароль?"
          description={`Прежний пароль перестанет действовать, а ${selected.name} выйдет из CRM на всех устройствах.`}
          confirmLabel="Выдать пароль"
          busyLabel="Выдаём"
          busy={busy}
          onConfirm={() => void givePassword(selected)}
          onCancel={() => setConfirming(null)}
        />
      )}

      {selected && confirming === "disable" && (
        <ConfirmDialog
          title="Закрыть доступ?"
          description={`${selected.name} сразу выйдет из CRM и не сможет войти. Имя останется в заявках, где этот сотрудник ответственный. Доступ можно открыть снова.`}
          confirmLabel="Закрыть доступ"
          busyLabel="Закрываем"
          busy={busy}
          onConfirm={() => void setDisabled(selected, true)}
          onCancel={() => setConfirming(null)}
        />
      )}

      {issued && <PasswordSheet issued={issued} onClose={() => setIssued(null)} />}

      <div className="pointer-events-none fixed inset-x-4 bottom-4 z-[60] mx-auto flex max-w-md flex-col gap-2 sm:inset-x-auto sm:right-6">
        {toast && <Toast key={toast.id} toast={toast} onDismiss={() => setToast(null)} />}
      </div>
    </div>
  )
}
