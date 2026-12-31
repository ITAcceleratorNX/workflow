import { useState } from "react"
import { Field } from "../components/fields"
import { AuthForm } from "./AuthForm"
import { LoginInput } from "./LoginInput"
import { PasswordInput } from "./PasswordInput"

interface LoginScreenProps {
  /** Почему показан вход, например администратора уже создал другой сотрудник. */
  note?: string
  onSubmit: (login: string, password: string) => Promise<void>
}

export function LoginScreen({ note, onSubmit }: LoginScreenProps) {
  const [login, setLogin] = useState("")
  const [password, setPassword] = useState("")

  return (
    <AuthForm
      title="Вход"
      note={note}
      submitLabel="Войти"
      pendingLabel="Проверяем"
      problem={!login.trim() ? "Введите логин" : !password ? "Введите пароль" : ""}
      onSubmit={() => onSubmit(login, password)}
      footer="Нет логина или забыли пароль? Обратитесь к администратору CRM."
    >
      <Field label="Логин">
        <LoginInput value={login} onChange={setLogin} />
      </Field>
      <Field label="Пароль">
        <PasswordInput value={password} onChange={setPassword} autoComplete="current-password" />
      </Field>
    </AuthForm>
  )
}
