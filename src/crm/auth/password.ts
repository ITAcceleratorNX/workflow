/** Что не так с новым паролем. Остальные правила проверяет сервер (api/_lib/passwords.js). */
export function newPasswordProblem(password: string, repeat: string) {
  if (!password) return "Придумайте новый пароль"
  if (password.length < 10) return "Пароль должен быть не короче 10 символов"
  if (password !== repeat) return "Пароли не совпадают. Введите новый пароль ещё раз"
  return ""
}
