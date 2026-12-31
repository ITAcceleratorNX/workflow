import { useState } from "react"
import type { FirstAdminDraft } from "../api"
import { Field, TextInput } from "../components/fields"
import { AuthForm } from "./AuthForm"
import { LoginInput } from "./LoginInput"
import { PasswordInput } from "./PasswordInput"
import { newPasswordProblem } from "./password"

/** Первый вход после перехода на личные логины. Показывается, пока в CRM нет ни одного сотрудника. */
export function SetupScreen({ onSubmit }: { onSubmit: (draft: FirstAdminDraft) => Promise<void> }) {
  const [draft, setDraft] = useState<FirstAdminDraft>({ shared_password: "", name: "", login: "", password: "" })
  const [repeat, setRepeat] = useState("")

  const set = (key: keyof FirstAdminDraft) => (value: string) => setDraft((current) => ({ ...current, [key]: value }))

  const problem = !draft.shared_password
    ? "Введите общий пароль"
    : !draft.name.trim()
      ? "Укажите имя и фамилию"
      : !draft.login.trim()
        ? "Придумайте логин"
        : newPasswordProblem(draft.password, repeat)

  return (
    <AuthForm
      title="Первый администратор"
      note="Теперь у каждого сотрудника свой логин. Подтвердите доступ прежним общим паролем и создайте себе личный вход. После этого общий пароль перестанет действовать."
      submitLabel="Создать и войти"
      pendingLabel="Создаём"
      problem={problem}
      onSubmit={() => onSubmit(draft)}
      footer="Этот шаг нужен один раз. Остальных сотрудников добавит администратор."
    >
      <Field label="Общий пароль CRM">
        <PasswordInput value={draft.shared_password} onChange={set("shared_password")} autoComplete="off" />
      </Field>
      <Field label="Имя и фамилия" hint="Так вас увидят коллеги в истории и комментариях">
        <TextInput value={draft.name} onChange={set("name")} />
      </Field>
      <Field label="Логин" hint="Латинские буквы и цифры, подойдёт рабочий email">
        <LoginInput value={draft.login} onChange={set("login")} />
      </Field>
      <Field label="Новый пароль" hint="Не короче 10 символов">
        <PasswordInput value={draft.password} onChange={set("password")} autoComplete="new-password" />
      </Field>
      <Field label="Новый пароль ещё раз">
        <PasswordInput value={repeat} onChange={setRepeat} autoComplete="new-password" />
      </Field>
    </AuthForm>
  )
}
